import { zValidator } from '@hono/zod-validator';
import {
  isValidPersonalPiiKey,
  personalSyncDetailBatchRequestSchema,
  personalSyncListBatchRequestSchema,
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
  filterPersonalIdsNeedingDetail,
  finalizePersonalListScan,
  queryPersonalSyncStatus,
  upsertPersonalDetailBatch,
  upsertPersonalListBatch,
} from '../repositories/personal';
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
  fetchModuleRawExcel,
  fetchPersonalListPage,
  fetchPersonalModalDetail,
  type MophSession,
} from '../services/moph-ci4-client';
import type { WorkerAppEnv, WorkerAppOptions } from '../types';

const DETAIL_FETCH_CONCURRENCY = 4;

async function initPersonalSyncSession(
  c: Context<WorkerAppEnv>,
  fetchFn?: typeof fetch,
): Promise<
  | {
      ok: true;
      colo: string;
      pid: string;
      password: string;
      piiKey: string;
      session: MophSession;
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

  const login = await createMophSession({ pid, password, fetchFn });
  if (!login.ok) {
    c.header('X-CF-Colo', colo);
    return {
      ok: false,
      response: c.json(
        {
          error: {
            code: 'UPSTREAM_LOGIN_FAILED',
            message: login.message,
          },
        },
        502,
      ),
    };
  }

  return { ok: true, colo, pid, password, piiKey, session: login.session };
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

        const fetched = await fetchModuleRawExcel({
          moduleKey,
          budgetYear,
          pid,
          password,
          fetchFn: options.fetchFn,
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
        const touched = await touchSyncMeta(c.env.DB, {
          budgetYear,
          moduleKey,
          contentHash,
          nowMs: getNowMs(),
        });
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

        const staged = await stageSyncRun(c.env.DB, {
          budgetYear: body.budgetYear,
          moduleKey: body.moduleKey,
          contentHash: body.contentHash,
          expectedRows: body.expectedRows,
          actorEmail: user.email,
          source,
          colo,
          nowMs: getNowMs(),
        });

        return c.json(staged, 201);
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

        const { response, source, colo } = committed.data;
        await appendAudit(c.env.DB, {
          email: user.email,
          scope: 'ALL',
          action: 'RUN_FETCH',
          details: `${response.moduleKey} [${response.budgetYear}] rows=${response.rowCount} source=${source} colo=${colo || 'unknown'}`,
          now: new Date(nowMs),
        });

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
        const init = await initPersonalSyncSession(c, options.fetchFn);
        if (!init.ok) return init.response;
        const { colo, pid, password, piiKey, session } = init;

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
          const fetched = await fetchPersonalListPage({
            session,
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
        const init = await initPersonalSyncSession(c, options.fetchFn);
        if (!init.ok) return init.response;
        const { colo, pid, password, piiKey, session } = init;

        const refreshBeforeIso = body.refreshOlderThanDays
          ? new Date(nowMs - body.refreshOlderThanDays * 86_400_000).toISOString()
          : undefined;

        let cursor = body.start;
        let recordsTotal = 0;
        let listPagesScanned = 0;
        let rowsScanned = 0;
        let skippedCount = 0;
        let hasMore = true;

        const targets: Array<{ personalId: string; rawCid: string; listStatus: string }> = [];

        for (let pageIdx = 0; pageIdx < body.maxListPages; pageIdx++) {
          if (targets.length >= body.maxModals) break;

          const fetched = await fetchPersonalListPage({
            session,
            start: cursor,
            length: body.length,
            draw: pageIdx + 1,
            fetchFn: options.fetchFn,
            maxAttempts: 2,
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

          listPagesScanned += 1;
          recordsTotal = fetched.page.recordsTotal;
          const returnedCount = fetched.page.rawRowCount;

          if (returnedCount === 0) {
            hasMore = false;
            break;
          }

          const neededIds = await filterPersonalIdsNeedingDetail(
            c.env.DB,
            fetched.page.rows.map((r) => r.personalId),
            { forceRefresh: body.forceRefresh, refreshBeforeIso },
          );

          let consumedRows = 0;
          for (const row of fetched.page.rows) {
            consumedRows += 1;
            rowsScanned += 1;
            if (!neededIds.has(row.personalId)) {
              skippedCount += 1;
              continue;
            }
            targets.push({
              personalId: row.personalId,
              rawCid: row.rawCid,
              listStatus: row.listStatus,
            });
            if (targets.length >= body.maxModals) {
              break;
            }
          }

          // Advance cursor strictly by rows actually inspected so remaining rows in a partial
          // page are visited on the next resumable batch call.
          if (targets.length >= body.maxModals && consumedRows < fetched.page.rows.length) {
            cursor += consumedRows;
          } else {
            cursor += returnedCount;
          }

          if (recordsTotal > 0 && cursor >= recordsTotal) {
            hasMore = false;
            break;
          }
        }

        const fetchedDetails: Array<{ detail: ParsedPersonalModalDetail; listStatus: string }> = [];
        let failedCount = 0;

        for (let i = 0; i < targets.length; i += DETAIL_FETCH_CONCURRENCY) {
          const wave = targets.slice(i, i + DETAIL_FETCH_CONCURRENCY);
          const waveResults = await Promise.all(
            wave.map(async (target) => {
              const res = await fetchPersonalModalDetail({
                session,
                personalId: target.personalId,
                rawCid: target.rawCid,
                fetchFn: options.fetchFn,
                maxAttempts: 1,
                secrets: [pid, password],
              });
              return { target, res };
            }),
          );

          for (const { target, res } of waveResults) {
            if (res.ok) {
              fetchedDetails.push({ detail: res.detail, listStatus: target.listStatus });
            } else {
              failedCount += 1;
            }
          }
        }

        let writtenCount = 0;
        if (fetchedDetails.length > 0) {
          const upserted = await upsertPersonalDetailBatch(c.env.DB, fetchedDetails, {
            piiKeyHex: piiKey,
            colo,
            recordsTotal,
            nowMs,
          });
          writtenCount = upserted.written;

          await appendAudit(c.env.DB, {
            email: user.email,
            scope: 'ALL',
            action: 'RUN_FETCH',
            details: `PERSONAL_DETAIL enriched=${fetchedDetails.length} written=${writtenCount} failed=${failedCount} nextStart=${cursor} colo=${colo}`,
            now: new Date(nowMs),
          });
        }

        c.header('X-CF-Colo', colo);
        return c.json(
          {
            start: body.start,
            nextStart: cursor,
            recordsTotal,
            listPagesScanned,
            rowsScanned,
            enrichedCount: fetchedDetails.length,
            writtenCount,
            skippedCount,
            failedCount,
            hasMore,
            colo,
          },
          200,
        );
      },
    );
}
