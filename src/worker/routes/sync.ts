import { zValidator } from '@hono/zod-validator';
import {
  ROLES,
  syncAbortRequestSchema,
  syncChunkRequestSchema,
  syncCommitRequestSchema,
  syncFetchRawRequestSchema,
  syncStageRequestSchema,
  syncTouchRequestSchema,
} from '@shared/index';
import { Hono, type Context } from 'hono';
import { resolveRequestColo } from '../lib/colo';
import { getAuthUser, requireAuth } from '../middleware/auth';
import { resolveTargetBudgetYear } from '../repositories/dashboard';
import {
  abortSyncRun,
  commitSyncRun,
  ingestSyncChunk,
  querySyncStatus,
  stageSyncRun,
  touchSyncMeta,
} from '../repositories/sync';
import { appendAudit } from '../services/audit';
import { fetchModuleRawExcel } from '../services/moph-ci4-client';
import type { WorkerAppEnv, WorkerAppOptions } from '../types';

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
    );
}
