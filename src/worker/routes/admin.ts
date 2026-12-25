import { zValidator } from '@hono/zod-validator';
import {
  adminBulkAssignVillagesRequestSchema,
  adminCreateUnitRequestSchema,
  adminCreateUserRequestSchema,
  adminUpdateUnitRequestSchema,
  adminUpdateUserRequestSchema,
  adminUpdateVillageRequestSchema,
  ROLES,
} from '@shared/index';
import { Hono, type Context } from 'hono';
import { getAuthUser, requireAuth } from '../middleware/auth';
import {
  bulkAssignAdminVillages,
  createAdminUnit,
  createAdminUser,
  queryAdminAreas,
  queryAdminAuditLogs,
  queryAdminOverview,
  queryAdminUnits,
  queryAdminUsers,
  updateAdminUnit,
  updateAdminUser,
  updateAdminVillage,
} from '../repositories/admin';
import { appendAudit } from '../services/audit';
import type { WorkerAppEnv, WorkerAppOptions } from '../types';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatZodError(issues: readonly { message?: string }[]): string {
  return issues[0]?.message?.trim() || 'ข้อมูลที่ส่งมาไม่ถูกต้อง';
}

function badRequest(c: Context, message: string, code = 'BAD_REQUEST') {
  return c.json({ error: { code, message } }, 400);
}

export function createAdminRoutes(options: WorkerAppOptions = {}) {
  const getNow = () => new Date(options.now ? options.now() : Date.now());
  // Strictly SUPER_ADMIN cookie session only (never SYNC_RUNNER_TOKEN)
  const superAdminAuth = requireAuth(ROLES.SUPER_ADMIN, {
    allowSyncRunner: false,
    now: options.now,
  });

  return new Hono<WorkerAppEnv>()
    .get('/overview', superAdminAuth, async (c) => {
      const overview = await queryAdminOverview(c.env.DB);
      return c.json(overview, 200);
    })
    .get('/users', superAdminAuth, async (c) => {
      const result = await queryAdminUsers(c.env.DB);
      return c.json(result, 200);
    })
    .post(
      '/users',
      superAdminAuth,
      zValidator('json', adminCreateUserRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const actor = getAuthUser(c);
        const body = c.req.valid('json');
        const created = await createAdminUser(c.env.DB, body);
        if (!created.ok) {
          return c.json(
            { error: { code: created.code, message: created.message } },
            created.status,
          );
        }

        await appendAudit(c.env.DB, {
          email: actor.email,
          scope: 'ALL',
          action: 'ADMIN_USER_CREATE',
          details: `target=${created.data.email} role=${created.data.role} unit=${created.data.unitCode || 'ALL'} active=${created.data.active ? 1 : 0}`,
          now: getNow(),
        });

        return c.json(created.data, 201);
      },
    )
    .patch(
      '/users/:email',
      superAdminAuth,
      zValidator('json', adminUpdateUserRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const actor = getAuthUser(c);
        const targetEmail = c.req.param('email');
        const body = c.req.valid('json');
        const updated = await updateAdminUser(c.env.DB, targetEmail, body, actor.email);
        if (!updated.ok) {
          return c.json(
            { error: { code: updated.code, message: updated.message } },
            updated.status,
          );
        }

        await appendAudit(c.env.DB, {
          email: actor.email,
          scope: 'ALL',
          action: 'ADMIN_USER_UPDATE',
          details: `target=${updated.data.email} role=${updated.data.role} unit=${updated.data.unitCode || 'ALL'} active=${updated.data.active ? 1 : 0}`,
          now: getNow(),
        });

        return c.json(updated.data, 200);
      },
    )
    .get('/units', superAdminAuth, async (c) => {
      const result = await queryAdminUnits(c.env.DB);
      return c.json(result, 200);
    })
    .post(
      '/units',
      superAdminAuth,
      zValidator('json', adminCreateUnitRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const actor = getAuthUser(c);
        const body = c.req.valid('json');
        const created = await createAdminUnit(c.env.DB, body);
        if (!created.ok) {
          return c.json(
            { error: { code: created.code, message: created.message } },
            created.status,
          );
        }

        await appendAudit(c.env.DB, {
          email: actor.email,
          scope: 'ALL',
          action: 'ADMIN_UNIT_CREATE',
          details: `code=${created.data.code} hospcode9=${created.data.hospcode9 || '-'} tambon=${created.data.tambon}`,
          now: getNow(),
        });

        return c.json(created.data, 201);
      },
    )
    .patch(
      '/units/:code',
      superAdminAuth,
      zValidator('json', adminUpdateUnitRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const actor = getAuthUser(c);
        const code = c.req.param('code');
        const body = c.req.valid('json');
        const updated = await updateAdminUnit(c.env.DB, code, body);
        if (!updated.ok) {
          return c.json(
            { error: { code: updated.code, message: updated.message } },
            updated.status,
          );
        }

        await appendAudit(c.env.DB, {
          email: actor.email,
          scope: 'ALL',
          action: 'ADMIN_UNIT_UPDATE',
          details: `code=${updated.data.code} hospcode9=${updated.data.hospcode9 || '-'} tambon=${updated.data.tambon} active=${updated.data.active ? 1 : 0}`,
          now: getNow(),
        });

        return c.json(updated.data, 200);
      },
    )
    .get('/areas', superAdminAuth, async (c) => {
      const result = await queryAdminAreas(c.env.DB);
      return c.json(result, 200);
    })
    .post(
      '/villages/bulk-assign',
      superAdminAuth,
      zValidator('json', adminBulkAssignVillagesRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const actor = getAuthUser(c);
        const body = c.req.valid('json');
        const result = await bulkAssignAdminVillages(c.env.DB, body.villageCodes, body.unitCode);
        if (!result.ok) {
          return c.json({ error: { code: result.code, message: result.message } }, result.status);
        }

        await appendAudit(c.env.DB, {
          email: actor.email,
          scope: 'ALL',
          action: 'ADMIN_VILLAGE_BULK_ASSIGN',
          details: `count=${result.data.updatedCount} unit=${result.data.unitCode || 'UNASSIGNED'}`,
          now: getNow(),
        });

        return c.json(result.data, 200);
      },
    )
    .patch(
      '/villages/:code',
      superAdminAuth,
      zValidator('json', adminUpdateVillageRequestSchema, (result, c) => {
        if (!result.success) {
          return badRequest(c, formatZodError(result.error.issues));
        }
      }),
      async (c) => {
        const actor = getAuthUser(c);
        const code = c.req.param('code');
        const body = c.req.valid('json');
        const updated = await updateAdminVillage(c.env.DB, code, body);
        if (!updated.ok) {
          return c.json(
            { error: { code: updated.code, message: updated.message } },
            updated.status,
          );
        }

        await appendAudit(c.env.DB, {
          email: actor.email,
          scope: 'ALL',
          action: 'ADMIN_VILLAGE_UPDATE',
          details: `village=${updated.data.code} (${updated.data.tambon} m.${updated.data.villageNo}) unit=${updated.data.unitCode || 'UNASSIGNED'} active=${updated.data.active ? 1 : 0}`,
          now: getNow(),
        });

        return c.json(updated.data, 200);
      },
    )
    .get('/audit-logs', superAdminAuth, async (c) => {
      const rawPage = c.req.query('page')?.trim() ?? '1';
      if (rawPage && !/^[1-9]\d*$/.test(rawPage)) {
        return badRequest(c, 'page must be a positive integer');
      }
      const page = Number.parseInt(rawPage || '1', 10);

      const dateFrom = c.req.query('dateFrom')?.trim() ?? '';
      const dateTo = c.req.query('dateTo')?.trim() ?? '';
      if (dateFrom && !ISO_DATE_RE.test(dateFrom)) {
        return badRequest(c, 'dateFrom must be YYYY-MM-DD');
      }
      if (dateTo && !ISO_DATE_RE.test(dateTo)) {
        return badRequest(c, 'dateTo must be YYYY-MM-DD');
      }

      const result = await queryAdminAuditLogs(c.env.DB, {
        page,
        action: c.req.query('action')?.trim() ?? '',
        search: c.req.query('search')?.trim() ?? '',
        dateFrom,
        dateTo,
        hideSync: c.req.query('hideSync') === '1',
      });

      return c.json(result, 200);
    });
}
