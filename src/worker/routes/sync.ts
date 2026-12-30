import { zValidator } from '@hono/zod-validator';
import {
  isValidPersonalPiiKey,
  personalSyncDetailBatchRequestSchema,
  personalSyncListBatchRequestSchema,
  personalSyncSnapshotRequestSchema,
  quoteColumns,
  ROLES,
  syncAbortRequestSchema,
  syncChunkRequestSchema,
  syncCommitRequestSchema,
  syncFetchRawRequestSchema,
  syncStageRequestSchema,
  syncTouchRequestSchema,
  type ParsedPersonalModalDetail,
} from '@shared/index';
import { Hono, type Context } from 'hono';
import { resolveRequestColo } from '../lib/colo';
import { getAuthUser, requireAuth } from '../middleware/auth';
import { resolveTargetBudgetYear } from '../repositories/dashboard';
import {
  finalizePersonalListScan,
  queryPersonalSyncStatus,
  selectPersonalDetailTargets,
  upsertPersonalDetailBatch,
  upsertPersonalListBatch,
} from '../repositories/personal';
import { captureRegistrySnapshot } from '../repositories/personal-snapshots';
import { captureDailyProgressSnapshot } from '../repositories/dashboard';
import { recordFirstDoneItems } from '../repositories/first-done-items';
import {
  abortSyncRun,
  commitSyncRun,
  ingestSyncChunk,
  querySyncStatus,
  stageSyncRun,
  touchSyncMeta,
} from '../repositories/sync';
import { appendAudit } from '../services/audit';
import {
  createMophSession,
  CSRF_COOKIE_NAME,
  FETCH_RAW_BUDGET_MS,
  fetchModuleRawExcel,
  fetchPersonalListPage,
  fetchPersonalModalDetail,
  getSessionCookieValue,
  type MophSession,
} from '../services/moph-ci4-client';
import {
  clearCachedMophSession,
  loadCachedMophSession,
  saveCachedMophSession,
} from '../services/moph-session-cache';
import type { WorkerAppEnv, WorkerAppOptions } from '../types';

const DETAIL_FETCH_CONCURRENCY = 4;

/** The daily data comes first: a failure here never fails the sync. */
async function tryRecordFirstDoneItems(
  step: 'touch' | 'commit',
  ...args: Parameters<typeof recordFirstDoneItems>
): Promise<void> {
  try {
    await recordFirstDoneItems(...args);
  } catch (err) {
    // The message of D1 names the table and the rule, never a value of the row
    console.error(
      `[sync/${step}] first day of items skipped:`,
      err instanceof Error ? err.message : 'unknown',
    );
  }
}

interface UpstreamSessionHandle {
  readonly session: MophSession;
  readonly canRetryOnExpiry: boolean;
  readonly invalidated: boolean;
  /** Replaces current session reference (e.g., with rotated session returned by `fetchModuleRawExcel`). */
  adoptSession(next: MophSession): void;
  /** Merges validated `Set-Cookie` rotations returned by concurrent requests. */
  mergeCookies(rotatedCookies: Record<string, string>): void;
  /** Invalidates D1 cache and performs a single fresh upstream login. */
  refreshOnce(): Promise<{ ok: true } | { ok: false; message: string }>;
  /** Clears D1 cache and marks handle invalidated so `persistIfChanged()` never re-writes a bad session. */
  invalidate(): Promise<void>;
  /** Persists the session to D1 if newly created/refreshed or if cookies rotated (skipped if invalidated). */
  persistIfChanged(): Promise<void>;
}

async function createUpstreamSessionHandle(
  db: D1Database,
  opts: {
    pid: string;
    password: string;
    piiKey: string | undefined;
    nowMs: number;
    fetchFn?: typeof fetch;
    deadlineAt?: number;
  },
): Promise<{ ok: true; handle: UpstreamSessionHandle } | { ok: false; message: string }> {
  const cached = await loadCachedMophSession(db, opts.piiKey, opts.nowMs);
  let session: MophSession;
  let fromCache: boolean;
  let savedToD1: boolean;
  let initialCookies: Record<string, string>;

  if (cached) {
    session = cached;
    fromCache = true;
    savedToD1 = true;
    initialCookies = { ...cached.allCookies };
  } else {
    const login = await createMophSession({
      pid: opts.pid,
      password: opts.password,
      fetchFn: opts.fetchFn,
      deadlineAt: opts.deadlineAt,
    });
    if (!login.ok) {
      return { ok: false, message: login.message };
    }
    session = login.session;
    fromCache = false;
    // Defer initial D1 write until request succeeds (cuts cold-start D1 writes from 2 to 1
    // and avoids caching a session that fails its first upstream request).
    savedToD1 = false;
    initialCookies = {};
  }

  let hasRefreshed = false;
  let invalidated = false;

  const handle: UpstreamSessionHandle = {
    get session() {
      return session;
    },
    get canRetryOnExpiry() {
      return fromCache && !hasRefreshed && !invalidated;
    },
    get invalidated() {
      return invalidated;
    },
    adoptSession(next: MophSession) {
      session = {
        ciSession: next.ciSession,
        csrfCookie: next.csrfCookie,
        allCookies: { ...next.allCookies },
      };
    },
    mergeCookies(rotatedCookies: Record<string, string>) {
      if (!rotatedCookies || Object.keys(rotatedCookies).length === 0) return;
      session.allCookies = { ...session.allCookies, ...rotatedCookies };
      const sid = getSessionCookieValue(session.allCookies);
      if (sid) session.ciSession = sid;
      const csrf = session.allCookies[CSRF_COOKIE_NAME];
      if (csrf) session.csrfCookie = csrf;
    },
    async refreshOnce() {
      hasRefreshed = true;
      fromCache = false;
      await clearCachedMophSession(db);
      const login = await createMophSession({
        pid: opts.pid,
        password: opts.password,
        fetchFn: opts.fetchFn,
        deadlineAt: opts.deadlineAt,
      });
      if (!login.ok) {
        invalidated = true;
        return { ok: false, message: login.message };
      }
      session = login.session;
      savedToD1 = false;
      initialCookies = {};
      return { ok: true };
    },
    async invalidate() {
      invalidated = true;
      await clearCachedMophSession(db);
    },
    async persistIfChanged() {
      if (invalidated) return;
      const wrote = await saveCachedMophSession(db, session, opts.piiKey, opts.nowMs, {
        previousCookies: savedToD1 ? initialCookies : undefined,
      });
      if (wrote || !savedToD1) {
        savedToD1 = true;
        initialCookies = { ...session.allCookies };
      }
    },
  };

  return { ok: true, handle };
}

async function initPersonalSyncSession(
  c: Context<WorkerAppEnv>,
  nowMs: number,
  fetchFn?: typeof fetch,
): Promise<
  | {
      ok: true;
      colo: string;
      pid: string;
      password: string;
      piiKey: string;
      sessionHandle: UpstreamSessionHandle;
    }
  | { ok: false; response: Response }
> {
  const colo = resolveRequestColo(c.req.raw, c.env.APP_ENV);
  const pid = c.env.LOGIN_PID?.trim();
  const password = c.env.LOGIN_PASSWORD?.trim();
  if (!pid || !password) {
    c.header('X-CF-Colo', colo);
    return {
      ok: false,
      response: c.json(
        {
          error: {
            code: 'MOPH_CREDENTIALS_NOT_CONFIGURED',
            message: 'Upstream MOPH credentials are not configured',
          },
        },
        503,
      ),
    };
  }

  const piiKey = c.env.PERSONAL_PII_KEY?.trim();
  if (!isValidPersonalPiiKey(piiKey)) {
    c.header('X-CF-Colo', colo);
    return {
      ok: false,
      response: c.json(
        {
          error: {
            code: 'PERSONAL_PII_KEY_NOT_CONFIGURED',
            message: 'Personal PII encryption key is not configured',
          },
        },
        503,
      ),
    };
  }

  const acquired = await createUpstreamSessionHandle(c.env.DB, {
    pid,
    password,
    piiKey,
    nowMs,
    fetchFn,
  });
  if (!acquired.ok) {
    c.header('X-CF-Colo', colo);
    return {
      ok: false,
      response: c.json(
        {
          error: {
            code: 'UPSTREAM_LOGIN_FAILED',
            message: acquired.message,
          },
        },
        502,
      ),
    };
  }

  return {
    ok: true,
    colo,
    pid,
    password,
    piiKey,
    sessionHandle: acquired.handle,
  };
}

async function fetchPersonalListPageWithAutoRelogin(
  handle: UpstreamSessionHandle,
  params: {
    start: number;
    length: number;
    draw: number;
    fetchFn?: typeof fetch;
    maxAttempts?: number;
    secrets: readonly string[];
    timestampMs: number;
  },
): Promise<
  | {
      ok: true;
      page: Awaited<ReturnType<typeof fetchPersonalListPage>> extends infer R
        ? R extends { ok: true; page: infer P }
          ? P
          : never
        : never;
    }
  | { ok: false; code: 'UPSTREAM_LOGIN_FAILED' | 'UPSTREAM_PERSONAL_LIST_FAILED'; message: string }
> {
  let fetched = await fetchPersonalListPage({
    session: handle.session,
    ...params,
  });

  if (!fetched.ok && fetched.sessionExpired && handle.canRetryOnExpiry) {
    const refreshed = await handle.refreshOnce();
    if (!refreshed.ok) {
      return { ok: false, code: 'UPSTREAM_LOGIN_FAILED', message: refreshed.message };
    }
    fetched = await fetchPersonalListPage({
      session: handle.session,
      ...params,
    });
  }

  if (!fetched.ok) {
    if (fetched.sessionExpired) {
      await handle.invalidate();
    }
    return { ok: false, code: fetched.code, message: fetched.message };
  }

  return { ok: true, page: fetched.page };
}

function formatZodError(issues: readonly { message?: string }[]): string {
  const first = issues[0]?.message?.trim();
  return first || 'Invalid request payload';
}

function badRequest(c: Context, message: string, code = 'BAD_REQUEST') {
  return c.json(
    {
      error: {
        code,
        message,
      },
    },
    400,
  );
}

/** The details of an audit entry about one source file. */
const describeRun = (
  { moduleKey, budgetYear }: { moduleKey: string; budgetYear: string },
  what: string,
  { source, colo }: { source: string; colo: string },
) => `${moduleKey} [${budgetYear}] ${what} source=${source} colo=${colo || 'unknown'}`;

export function createSyncRoutes(options: WorkerAppOptions = {}) {
  const getNowMs = () => (options.now ? options.now() : Date.now());
  const syncAuth = requireAuth(ROLES.SUPER_ADMIN, {
    allowSyncRunner: true,
    now: options.now,
  });

  return new Hono<WorkerAppEnv>()
    .get('/status', syncAuth, async (c) => {
      const user = getAuthUser(c);
      const nowMs = getNowMs();
      const budgetYear = await resolveTargetBudgetYear(c.env.DB, c.req.query('budgetYear'), nowMs);
      if (!budgetYear) {
        return badRequest(c, 'budgetYear must be a 4-digit Thai fiscal year in 2565..2650');
      }

      const status = await querySyncStatus(c.env.DB, budgetYear, nowMs);

      if (user.authMethod === 'session') {
        await appendAudit(c.env.DB, {
          email: user.email,
          scope: 'ALL',
          action: 'VIEW_SYNC_STATUS',
          details: budgetYear,
          now: new Date(nowMs),
        });
      }

      return c.json(status, 200);
    })
    .post(
      '/fetch-raw',
      syncAuth,
      zValidator('json', syncFetchRawRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const { moduleKey, budgetYear } = c.req.valid('json');
        const deadlineAt = Date.now() + FETCH_RAW_BUDGET_MS;
        const nowMs = getNowMs();
        const colo = resolveRequestColo(c.req.raw, c.env.APP_ENV);

        const pid = c.env.LOGIN_PID?.trim();
        const password = c.env.LOGIN_PASSWORD?.trim();
        if (!pid || !password) {
          c.header('X-CF-Colo', colo);
          return c.json(
            {
              error: {
                code: 'MOPH_CREDENTIALS_NOT_CONFIGURED',
                message: 'Upstream MOPH credentials are not configured',
              },
            },
            503,
          );
        }

        const piiKey = c.env.PERSONAL_PII_KEY?.trim();
        const acquired = await createUpstreamSessionHandle(c.env.DB, {
          pid,
          password,
          piiKey,
          nowMs,
          fetchFn: options.fetchFn,
          deadlineAt,
        });
        if (!acquired.ok) {
          c.header('X-CF-Colo', colo);
          return c.json(
            {
              error: {
                code: 'UPSTREAM_LOGIN_FAILED',
                message: acquired.message,
              },
            },
            502,
          );
        }

        const sessionHandle = acquired.handle;
        let fetched = await fetchModuleRawExcel({
          moduleKey,
          budgetYear,
          pid,
          password,
          existingSession: sessionHandle.session,
          fetchFn: options.fetchFn,
          deadlineAt,
        });

        // If a cached session expired upstream, invalidate once, re-login once, and retry
        if (!fetched.ok && fetched.sessionExpired && sessionHandle.canRetryOnExpiry) {
          const refreshed = await sessionHandle.refreshOnce();
          if (!refreshed.ok) {
            c.header('X-CF-Colo', colo);
            return c.json(
              {
                error: {
                  code: 'UPSTREAM_LOGIN_FAILED',
                  message: refreshed.message,
                },
              },
              502,
            );
          }

          fetched = await fetchModuleRawExcel({
            moduleKey,
            budgetYear,
            pid,
            password,
            existingSession: sessionHandle.session,
            fetchFn: options.fetchFn,
            deadlineAt,
          });
        }

        if (!fetched.ok) {
          if (fetched.sessionExpired) {
            await sessionHandle.invalidate();
          }
          c.header('X-CF-Colo', colo);
          return c.json(
            {
              error: {
                code: fetched.code,
                message: fetched.message,
              },
            },
            502,
          );
        }

        sessionHandle.adoptSession(fetched.session);
        await sessionHandle.persistIfChanged();

        c.header('Content-Type', fetched.contentType);
        c.header('Cache-Control', 'no-store');
        c.header('X-CF-Colo', colo);
        c.header('X-Upstream-FileName', fetched.fileName);

        return c.body(fetched.stream, 200);
      },
    )
    .post(
      '/touch',
      syncAuth,
      zValidator('json', syncTouchRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const { moduleKey, budgetYear, contentHash } = c.req.valid('json');
        const nowMs = getNowMs();
        const touched = await touchSyncMeta(c.env.DB, {
          budgetYear,
          moduleKey,
          contentHash,
          nowMs,
        });
        if (touched.skipped) {
          try {
            await captureDailyProgressSnapshot(c.env.DB, budgetYear, nowMs, {
              skipIfExistsForDate: true,
            });
          } catch (err) {
            console.error(
              '[sync/touch] daily progress snapshot skipped:',
              err instanceof Error ? err.message : 'unknown',
            );
          }
          await tryRecordFirstDoneItems('touch', c.env.DB, { budgetYear, moduleKey, nowMs });
        }
        return c.json(touched, 200);
      },
    )
    .post(
      '/stage',
      syncAuth,
      zValidator('json', syncStageRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const user = getAuthUser(c);
        const body = c.req.valid('json');
        const colo = body.colo?.trim() || resolveRequestColo(c.req.raw, c.env.APP_ENV);
        const source = body.source ?? (user.authMethod === 'sync_runner' ? 'runner' : 'console');
        const nowMs = getNowMs();

        const staged = await stageSyncRun(c.env.DB, {
          budgetYear: body.budgetYear,
          moduleKey: body.moduleKey,
          contentHash: body.contentHash,
          expectedRows: body.expectedRows,
          actorEmail: user.email,
          source,
          colo,
          nowMs,
          acceptFewerRows: body.acceptFewerRows,
          acceptMissingColumns: body.acceptMissingColumns,
          titleLines: body.titleLines,
          headers: body.headers,
          cutIdCount: body.cutIdCount,
        });
        if (!staged.ok) {
          await appendAudit(c.env.DB, {
            email: user.email,
            scope: 'ALL',
            action: 'SYNC_REFUSED',
            details: describeRun(body, staged.refusalDetail ?? '', { source, colo }),
            now: new Date(nowMs),
          });
          return c.json({ error: { code: staged.code, message: staged.message } }, staged.status);
        }

        return c.json(staged.data, 201);
      },
    )
    .post(
      '/chunk',
      syncAuth,
      zValidator('json', syncChunkRequestSchema, (result, c) => {
        if (!result.success) {
          const msg = formatZodError(result.error.issues);
          const code = msg.includes('เลขบัตรประชาชน') ? 'FORBIDDEN_PII_FIELD' : 'BAD_REQUEST';
          return badRequest(c, msg, code);
        }
      }),
      async (c) => {
        const chunk = c.req.valid('json');
        const result = await ingestSyncChunk(c.env.DB, chunk);
        if (!result.ok) {
          return c.json(
            {
              error: {
                code: result.code,
                message: result.message,
              },
            },
            result.status,
          );
        }
        return c.json(result.data, 200);
      },
    )
    .post(
      '/commit',
      syncAuth,
      zValidator('json', syncCommitRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const user = getAuthUser(c);
        const nowMs = getNowMs();
        const { runId } = c.req.valid('json');

        const committed = await commitSyncRun(c.env.DB, runId, nowMs);
        if (!committed.ok) {
          return c.json(
            {
              error: {
                code: committed.code,
                message: committed.message,
              },
            },
            committed.status,
          );
        }

        const { response, cutIdCount, columnChanges, source, colo } = committed.data;
        const cutIds = cutIdCount > 0 ? ` cutIds=${cutIdCount}` : '';
        try {
          await captureDailyProgressSnapshot(c.env.DB, response.budgetYear, nowMs);
        } catch (err) {
          console.error(
            '[sync/commit] daily progress snapshot skipped:',
            err instanceof Error ? err.message : 'unknown',
          );
        }
        await tryRecordFirstDoneItems('commit', c.env.DB, { ...response, nowMs });

        await appendAudit(c.env.DB, {
          email: user.email,
          scope: 'ALL',
          action: 'RUN_FETCH',
          details: describeRun(response, `rows=${response.rowCount}${cutIds}`, { source, colo }),
          now: new Date(nowMs),
        });
        if (columnChanges) {
          const { added, removed } = columnChanges;
          const changes = [
            ...(added.length > 0 ? [`added=${quoteColumns(added)}`] : []),
            ...(removed.length > 0 ? [`removed=${quoteColumns(removed)}`] : []),
          ].join(' ');
          await appendAudit(c.env.DB, {
            email: user.email,
            scope: 'ALL',
            action: 'SYNC_COLUMNS_CHANGED',
            details: describeRun(response, changes, { source, colo }),
            now: new Date(nowMs),
          });
        }

        return c.json(response, 200);
      },
    )
    .post(
      '/abort',
      syncAuth,
      zValidator('json', syncAbortRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const { runId, reason } = c.req.valid('json');
        const aborted = await abortSyncRun(c.env.DB, runId, reason, getNowMs());
        if (!aborted.ok) {
          return c.json(
            {
              error: {
                code: aborted.code,
                message: aborted.message,
              },
            },
            aborted.status,
          );
        }

        return c.json(aborted.data, 200);
      },
    )
    .get('/personal/status', syncAuth, async (c) => {
      const status = await queryPersonalSyncStatus(c.env.DB);
      return c.json(status, 200);
    })
    .post(
      '/personal/sync-list-batch',
      syncAuth,
      zValidator('json', personalSyncListBatchRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const user = getAuthUser(c);
        const nowMs = getNowMs();
        const body = c.req.valid('json');
        const init = await initPersonalSyncSession(c, nowMs, options.fetchFn);
        if (!init.ok) return init.response;
        const { colo, pid, password, piiKey, sessionHandle } = init;

        const scanId = body.scanId?.trim() || crypto.randomUUID();
        // A full scan (eligible for soft-deactivation) requires fullScan=true AND either
        // starting at offset 0 or continuing an existing scanId.
        const isFullScan = body.fullScan && (body.start === 0 || Boolean(body.scanId));
        let cursor = body.start;
        let recordsTotal = 0;
        let pagesFetched = 0;
        let rowsScanned = 0;
        let rowsWritten = 0;
        let rowsSkipped = 0;
        let reachedEnd = false;

        for (let pageIdx = 0; pageIdx < body.maxPages; pageIdx++) {
          const fetched = await fetchPersonalListPageWithAutoRelogin(sessionHandle, {
            start: cursor,
            length: body.length,
            draw: pageIdx + 1,
            fetchFn: options.fetchFn,
            secrets: [pid, password],
            timestampMs: nowMs + pageIdx,
          });

          if (!fetched.ok) {
            c.header('X-CF-Colo', colo);
            return c.json(
              {
                error: {
                  code: fetched.code,
                  message: fetched.message,
                },
              },
              502,
            );
          }

          pagesFetched += 1;
          recordsTotal = fetched.page.recordsTotal;
          const returnedCount = fetched.page.rawRowCount;

          if (returnedCount === 0) {
            reachedEnd = true;
            break;
          }

          const upserted = await upsertPersonalListBatch(c.env.DB, fetched.page.rows, {
            scanId,
            piiKeyHex: piiKey,
            nowMs,
            fullScan: isFullScan,
          });

          rowsScanned += fetched.page.rows.length;
          rowsWritten += upserted.written;
          rowsSkipped += upserted.skipped;
          cursor += returnedCount;

          if (recordsTotal > 0 && cursor >= recordsTotal) {
            reachedEnd = true;
            break;
          }
        }

        await sessionHandle.persistIfChanged();

        let deactivatedCount = 0;
        const completed = reachedEnd && pagesFetched > 0;
        if (completed) {
          const allowDeactivate = isFullScan && recordsTotal > 0 && cursor >= recordsTotal;
          const finalized = await finalizePersonalListScan(c.env.DB, {
            scanId,
            recordsTotal,
            colo,
            nowMs,
            allowDeactivate,
          });
          deactivatedCount = finalized.deactivatedCount;

          await appendAudit(c.env.DB, {
            email: user.email,
            scope: 'ALL',
            action: 'RUN_FETCH',
            details: `PERSONAL_LIST total=${recordsTotal} active=${finalized.activeCount} deactivated=${deactivatedCount} colo=${colo}`,
            now: new Date(nowMs),
          });
        }

        c.header('X-CF-Colo', colo);
        return c.json(
          {
            scanId,
            start: body.start,
            nextStart: cursor,
            recordsTotal,
            pagesFetched,
            rowsScanned,
            rowsWritten,
            rowsSkipped,
            deactivatedCount,
            syncedAt: new Date(nowMs).toISOString(),
            completed,
            hasMore: !completed,
            colo,
          },
          200,
        );
      },
    )
    .post(
      '/personal/sync-detail-batch',
      syncAuth,
      zValidator('json', personalSyncDetailBatchRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const user = getAuthUser(c);
        const nowMs = getNowMs();
        const body = c.req.valid('json');
        const init = await initPersonalSyncSession(c, nowMs, options.fetchFn);
        if (!init.ok) return init.response;
        const { colo, pid, password, piiKey, sessionHandle } = init;

        const refreshBeforeMs = body.refreshBefore
          ? Date.parse(body.refreshBefore)
          : body.refreshOlderThanDays
            ? nowMs - body.refreshOlderThanDays * 86_400_000
            : undefined;

        const { targets, unreadableCount, hasMore } = await selectPersonalDetailTargets(c.env.DB, {
          refreshBeforeMs,
          skip: body.start,
          limit: body.maxModals,
          piiKeyHex: piiKey,
        });

        const fetchedDetails: ParsedPersonalModalDetail[] = [];
        let failedCount = unreadableCount;

        for (let i = 0; i < targets.length; i += DETAIL_FETCH_CONCURRENCY) {
          const wave = targets.slice(i, i + DETAIL_FETCH_CONCURRENCY);
          const waveResults = await Promise.all(
            wave.map(async (target) => {
              const res = await fetchPersonalModalDetail({
                session: sessionHandle.session,
                personalId: target.personalId,
                rawCid: target.rawCid,
                fetchFn: options.fetchFn,
                maxAttempts: 1,
                secrets: [pid, password],
              });
              return { target, res };
            }),
          );

          const expiredTargets: typeof wave = [];
          let sawUnhandledExpiry = false;
          for (const { target, res } of waveResults) {
            if (res.ok) {
              sessionHandle.mergeCookies(res.rotatedCookies);
              fetchedDetails.push(res.detail);
            } else if (res.sessionExpired && sessionHandle.canRetryOnExpiry) {
              expiredTargets.push(target);
            } else {
              if (res.sessionExpired) sawUnhandledExpiry = true;
              failedCount += 1;
            }
          }

          if (expiredTargets.length > 0) {
            const refreshed = await sessionHandle.refreshOnce();
            if (refreshed.ok) {
              const retryResults = await Promise.all(
                expiredTargets.map((target) =>
                  fetchPersonalModalDetail({
                    session: sessionHandle.session,
                    personalId: target.personalId,
                    rawCid: target.rawCid,
                    fetchFn: options.fetchFn,
                    maxAttempts: 1,
                    secrets: [pid, password],
                  }),
                ),
              );
              let retrySawExpiry = false;
              for (const res of retryResults) {
                if (res.ok) {
                  sessionHandle.mergeCookies(res.rotatedCookies);
                  fetchedDetails.push(res.detail);
                } else {
                  if (res.sessionExpired) retrySawExpiry = true;
                  failedCount += 1;
                }
              }
              if (retrySawExpiry) {
                await sessionHandle.invalidate();
                const remainingTargets = targets.length - (i + wave.length);
                failedCount += Math.max(0, remainingTargets);
                break;
              }
            } else {
              // Refresh failed: stop dispatching further waves against a dead session
              // and do not re-persist expired cookies to D1.
              const remainingTargets = targets.length - (i + wave.length);
              failedCount += expiredTargets.length + Math.max(0, remainingTargets);
              break;
            }
          } else if (sawUnhandledExpiry) {
            await sessionHandle.invalidate();
            const remainingTargets = targets.length - (i + wave.length);
            failedCount += Math.max(0, remainingTargets);
            break;
          }
        }

        await sessionHandle.persistIfChanged();

        // Fetched people left the queue; failed ones still lead it, so the next batch skips them.
        const nextStart = body.start + failedCount;

        let writtenCount = 0;
        if (fetchedDetails.length > 0) {
          const upserted = await upsertPersonalDetailBatch(c.env.DB, fetchedDetails, {
            piiKeyHex: piiKey,
            colo,
            nowMs,
          });
          writtenCount = upserted.written;

          await appendAudit(c.env.DB, {
            email: user.email,
            scope: 'ALL',
            action: 'RUN_FETCH',
            details: `PERSONAL_DETAIL enriched=${fetchedDetails.length} written=${writtenCount} failed=${failedCount} nextStart=${nextStart} colo=${colo}`,
            now: new Date(nowMs),
          });
        }

        c.header('X-CF-Colo', colo);
        return c.json(
          {
            start: body.start,
            nextStart,
            enrichedCount: fetchedDetails.length,
            writtenCount,
            failedCount,
            hasMore,
            colo,
          },
          200,
        );
      },
    )
    .post(
      '/personal/snapshot',
      syncAuth,
      zValidator('json', personalSyncSnapshotRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        // The refresh is already committed. What happens here goes to the audit log, where
        // administrators can see that a week is missing
        const nowMs = getNowMs();
        const report = (result: string) =>
          appendAudit(c.env.DB, {
            email: getAuthUser(c).email,
            scope: 'ALL',
            action: 'RUN_FETCH',
            details: `PERSONAL_SNAPSHOT ${result}`,
            now: new Date(nowMs),
          });
        try {
          const startedMs = Date.parse(c.req.valid('json').refreshStartedAt);
          const captured = await captureRegistrySnapshot(c.env.DB, startedMs, nowMs);
          await report(
            captured
              ? `saved date=${captured.snapshotDate} units=${captured.unitCount}`
              : 'not saved: refresh incomplete',
          );
          return c.json(
            { saved: captured !== null, snapshotDate: '', unitCount: 0, ...captured },
            200,
          );
        } catch (err) {
          console.error(
            '[sync/personal/snapshot] registry snapshot failed:',
            err instanceof Error ? err.message : 'unknown',
          );
          await report('failed');
          return c.json(
            { error: { code: 'SNAPSHOT_FAILED', message: 'Registry snapshot was not written' } },
            500,
          );
        }
      },
    );
}
