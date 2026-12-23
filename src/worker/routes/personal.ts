import {
  isValidPersonalPiiKey,
  personalDoctorGapFilterSchema,
  ROLES,
  type PersonalDoctorGapFilter,
} from '@shared/index';
import { Hono, type Context } from 'hono';
import { getAuthUser, requireAuth } from '../middleware/auth';
import {
  queryPersonalAnalytics,
  queryPersonalDetailById,
  queryPersonalListPage,
  queryPersonalSummary,
} from '../repositories/personal';
import { appendAudit } from '../services/audit';
import type { WorkerAppEnv, WorkerAppOptions } from '../types';

function badRequest(c: Context<WorkerAppEnv>, message: string) {
  return c.json(
    {
      error: {
        code: 'BAD_REQUEST',
        message,
      },
    },
    400,
  );
}

function parsePageQuery(
  raw: string | undefined,
): { ok: true; value: number } | { ok: false; message: string } {
  if (raw === undefined || raw === '') return { ok: true, value: 1 };
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    return { ok: false, message: 'page must be a positive integer' };
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return { ok: false, message: 'page must be a positive integer' };
  }
  return { ok: true, value: parsed };
}

/**
 * Read-only Personal Registry API (`/api/personal/*`, ADR-0008).
 * Strictly restricted to district-level roles (`SUPER_ADMIN` and `ADMIN`).
 * Zero mutation endpoints are exposed.
 */
export function createPersonalRoutes(options: WorkerAppOptions = {}) {
  const getNowMs = () => (options.now ? options.now() : Date.now());
  const districtAuth = requireAuth(ROLES.ADMIN, { now: options.now });

  return new Hono<WorkerAppEnv>()
    .get('/summary', districtAuth, async (c) => {
      const summary = await queryPersonalSummary(c.env.DB);
      return c.json(summary, 200);
    })
    .get('/analytics', districtAuth, async (c) => {
      const analytics = await queryPersonalAnalytics(c.env.DB);
      return c.json(analytics, 200);
    })
    .get('/', districtAuth, async (c) => {
      const parsedPage = parsePageQuery(c.req.query('page'));
      if (!parsedPage.ok) {
        return badRequest(c, parsedPage.message);
      }

      const rawDetailState = c.req.query('detailState')?.trim() || 'all';
      if (!['all', 'synced', 'pending'].includes(rawDetailState)) {
        return badRequest(c, 'detailState must be "all", "synced", or "pending"');
      }

      const rawActiveState = c.req.query('activeState')?.trim() || 'active';
      if (!['active', 'inactive', 'all'].includes(rawActiveState)) {
        return badRequest(c, 'activeState must be "active", "inactive", or "all"');
      }

      const rawDoctorGap = c.req.query('doctorGap')?.trim() || '';
      let doctorGap: PersonalDoctorGapFilter | undefined;
      if (rawDoctorGap) {
        const parsedGap = personalDoctorGapFilterSchema.safeParse(rawDoctorGap);
        if (!parsedGap.success) {
          return badRequest(
            c,
            'doctorGap must be "missing_doctor1", "missing_doctor2", "missing_doctor3", or "missing_any"',
          );
        }
        doctorGap = parsedGap.data;
      }

      const search = c.req.query('search')?.trim();
      if (search && search.length > 100) {
        return badRequest(c, 'search query must be at most 100 characters');
      }

      const result = await queryPersonalListPage(
        c.env.DB,
        {
          page: parsedPage.value,
          hospcode: c.req.query('hospcode')?.trim() || undefined,
          tambon: c.req.query('tambon')?.trim() || undefined,
          status: c.req.query('status')?.trim() || undefined,
          elderlyGroup: c.req.query('elderlyGroup')?.trim() || undefined,
          oskStatus: c.req.query('oskStatus')?.trim() || undefined,
          disease: c.req.query('disease')?.trim() || undefined,
          doctorGap,
          detailState: rawDetailState as 'all' | 'synced' | 'pending',
          activeState: rawActiveState as 'active' | 'inactive' | 'all',
          search,
        },
        c.env.PERSONAL_PII_KEY,
      );

      return c.json(result, 200);
    })
    .get('/:personalId', districtAuth, async (c) => {
      const user = getAuthUser(c);
      const personalId = c.req.param('personalId')?.trim() ?? '';
      if (!/^\d{1,20}$/.test(personalId)) {
        return badRequest(c, 'personalId must be a numeric identifier');
      }

      const piiKey = c.env.PERSONAL_PII_KEY?.trim();
      if (!isValidPersonalPiiKey(piiKey)) {
        return c.json(
          {
            error: {
              code: 'PERSONAL_PII_KEY_NOT_CONFIGURED',
              message: 'Personal PII encryption key is not configured',
            },
          },
          503,
        );
      }

      const detail = await queryPersonalDetailById(c.env.DB, personalId, piiKey);
      if (!detail) {
        return c.json(
          {
            error: {
              code: 'PERSONAL_NOT_FOUND',
              message: 'Personal record not found',
            },
          },
          404,
        );
      }

      // Audit detail inspection using personal_id ONLY (zero citizen PII or CID logged)
      await appendAudit(c.env.DB, {
        email: user.email,
        scope: 'ALL',
        action: 'VIEW_PERSONAL_DETAIL',
        details: `personal_id=${personalId}`,
        now: new Date(getNowMs()),
      });

      return c.json(detail, 200);
    });
}
