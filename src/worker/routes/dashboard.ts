import { hasRole, ROLES } from '@shared/index';
import { Hono, type Context } from 'hono';
import { getAuthUser, requireAuth } from '../middleware/auth';
import {
  MAX_TAMBON_FILTER_COUNT,
  MAX_UNIT_FILTER_COUNT,
  queryBudgetYears,
  queryDashboardOverview,
  queryDashboardUnits,
  queryElderlyOverview,
  queryElderlyScreenedPage,
  queryGenericDataset,
  queryTambons,
  resolveTargetBudgetYear,
  type ElderlyResultFilter,
} from '../repositories/dashboard';
import { resolveUserAccessScope } from '../services/unit-resolution';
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

function parseCsvQueryList(
  rawValues: string[] | undefined,
  paramName: string,
  maxCount: number,
): { ok: true; value: string[] } | { ok: false; message: string } {
  if (!rawValues || rawValues.length === 0) {
    return { ok: true, value: [] };
  }

  const seen = new Set<string>();
  const values: string[] = [];
  for (const raw of rawValues) {
    for (const part of raw.split(',')) {
      const trimmed = part.trim();
      if (trimmed.length > 0 && !seen.has(trimmed)) {
        seen.add(trimmed);
        values.push(trimmed);
      }
    }
  }

  if (values.length > maxCount) {
    return {
      ok: false,
      message: `${paramName} filter may contain at most ${maxCount} values`,
    };
  }

  return { ok: true, value: values };
}

function parseTambonQuery(rawValues: string[] | undefined) {
  return parseCsvQueryList(rawValues, 'tambon', MAX_TAMBON_FILTER_COUNT);
}

function parseUnitQuery(rawValues: string[] | undefined) {
  return parseCsvQueryList(rawValues, 'unit', MAX_UNIT_FILTER_COUNT);
}

function parsePageQuery(
  raw: string | undefined,
): { ok: true; value: number } | { ok: false; message: string } {
  if (raw === undefined || raw === '') {
    return { ok: true, value: 1 };
  }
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

function parseResultFilterQuery(
  raw: string | undefined,
): { ok: true; value: ElderlyResultFilter } | { ok: false; message: string } {
  if (raw === undefined || raw === '') {
    return { ok: true, value: '' };
  }
  const trimmed = raw.trim();
  if (trimmed === 'ปกติ' || trimmed === 'เสี่ยง') {
    return { ok: true, value: trimmed };
  }
  return { ok: false, message: 'resultFilter must be "ปกติ" or "เสี่ยง"' };
}

export function createDashboardRoutes(options: WorkerAppOptions = {}) {
  const getNowMs = () => (options.now ? options.now() : Date.now());
  const staffAuth = requireAuth(ROLES.STAFF, { now: options.now });

  return new Hono<WorkerAppEnv>()
    .get('/budget-years', staffAuth, async (c) => {
      const info = await queryBudgetYears(c.env.DB, getNowMs());
      return c.json(info, 200);
    })
    .get('/tambons', staffAuth, async (c) => {
      const user = getAuthUser(c);
      const budgetYear = await resolveTargetBudgetYear(
        c.env.DB,
        c.req.query('budgetYear'),
        getNowMs(),
      );
      if (!budgetYear) {
        return badRequest(c, 'budgetYear must be a 4-digit Thai fiscal year in 2565..2650');
      }

      const access = await resolveUserAccessScope(c.env.DB, user);
      const result = await queryTambons(c.env.DB, budgetYear, access.tambonScope, access.unitScope);
      return c.json(result, 200);
    })
    .get('/dashboard/units', staffAuth, async (c) => {
      const user = getAuthUser(c);
      const budgetYear = await resolveTargetBudgetYear(
        c.env.DB,
        c.req.query('budgetYear'),
        getNowMs(),
      );
      if (!budgetYear) {
        return badRequest(c, 'budgetYear must be a 4-digit Thai fiscal year in 2565..2650');
      }

      const access = await resolveUserAccessScope(c.env.DB, user);
      const result = await queryDashboardUnits(
        c.env.DB,
        budgetYear,
        access.tambonScope,
        access.unitScope,
      );
      return c.json(result, 200);
    })
    .get('/dashboard/overview', staffAuth, async (c) => {
      const user = getAuthUser(c);
      const budgetYear = await resolveTargetBudgetYear(
        c.env.DB,
        c.req.query('budgetYear'),
        getNowMs(),
      );
      if (!budgetYear) {
        return badRequest(c, 'budgetYear must be a 4-digit Thai fiscal year in 2565..2650');
      }

      const parsedTambons = parseTambonQuery(c.req.queries('tambon'));
      if (!parsedTambons.ok) {
        return badRequest(c, parsedTambons.message);
      }

      const parsedUnits = parseUnitQuery(c.req.queries('unit'));
      if (!parsedUnits.ok) {
        return badRequest(c, parsedUnits.message);
      }

      const access = await resolveUserAccessScope(c.env.DB, user);
      const result = await queryDashboardOverview(c.env.DB, budgetYear, access.tambonScope, {
        tambonFilter: parsedTambons.value,
        unitScope: access.unitScope,
        unitFilter: parsedUnits.value,
      });
      return c.json(result, 200);
    })
    .get('/ncds', staffAuth, async (c) => {
      const user = getAuthUser(c);
      const budgetYear = await resolveTargetBudgetYear(
        c.env.DB,
        c.req.query('budgetYear'),
        getNowMs(),
      );
      if (!budgetYear) {
        return badRequest(c, 'budgetYear must be a 4-digit Thai fiscal year in 2565..2650');
      }

      const parsedTambons = parseTambonQuery(c.req.queries('tambon'));
      if (!parsedTambons.ok) {
        return badRequest(c, parsedTambons.message);
      }

      const parsedUnits = parseUnitQuery(c.req.queries('unit'));
      if (!parsedUnits.ok) {
        return badRequest(c, parsedUnits.message);
      }

      const access = await resolveUserAccessScope(c.env.DB, user);
      const maskNames = !hasRole(user, ROLES.ADMIN);
      const result = await queryGenericDataset(c.env.DB, 'NCDS', budgetYear, access.tambonScope, {
        maskNames,
        tambonFilter: parsedTambons.value,
        unitScope: access.unitScope,
        unitFilter: parsedUnits.value,
      });
      return c.json(result, 200);
    })
    .get('/carb', staffAuth, async (c) => {
      const user = getAuthUser(c);
      const budgetYear = await resolveTargetBudgetYear(
        c.env.DB,
        c.req.query('budgetYear'),
        getNowMs(),
      );
      if (!budgetYear) {
        return badRequest(c, 'budgetYear must be a 4-digit Thai fiscal year in 2565..2650');
      }

      const parsedTambons = parseTambonQuery(c.req.queries('tambon'));
      if (!parsedTambons.ok) {
        return badRequest(c, parsedTambons.message);
      }

      const parsedUnits = parseUnitQuery(c.req.queries('unit'));
      if (!parsedUnits.ok) {
        return badRequest(c, parsedUnits.message);
      }

      const access = await resolveUserAccessScope(c.env.DB, user);
      const maskNames = !hasRole(user, ROLES.ADMIN);
      const result = await queryGenericDataset(c.env.DB, 'CARB', budgetYear, access.tambonScope, {
        maskNames,
        tambonFilter: parsedTambons.value,
        unitScope: access.unitScope,
        unitFilter: parsedUnits.value,
      });
      return c.json(result, 200);
    })
    .get('/elderly', staffAuth, async (c) => {
      const user = getAuthUser(c);
      const budgetYear = await resolveTargetBudgetYear(
        c.env.DB,
        c.req.query('budgetYear'),
        getNowMs(),
      );
      if (!budgetYear) {
        return badRequest(c, 'budgetYear must be a 4-digit Thai fiscal year in 2565..2650');
      }

      const parsedTambons = parseTambonQuery(c.req.queries('tambon'));
      if (!parsedTambons.ok) {
        return badRequest(c, parsedTambons.message);
      }

      const parsedUnits = parseUnitQuery(c.req.queries('unit'));
      if (!parsedUnits.ok) {
        return badRequest(c, parsedUnits.message);
      }

      const access = await resolveUserAccessScope(c.env.DB, user);
      const maskNames = !hasRole(user, ROLES.ADMIN);
      const result = await queryElderlyOverview(c.env.DB, budgetYear, access.tambonScope, {
        maskNames,
        tambonFilter: parsedTambons.value,
        unitScope: access.unitScope,
        unitFilter: parsedUnits.value,
      });
      return c.json(result, 200);
    })
    .get('/elderly/screened', staffAuth, async (c) => {
      const user = getAuthUser(c);
      const budgetYear = await resolveTargetBudgetYear(
        c.env.DB,
        c.req.query('budgetYear'),
        getNowMs(),
      );
      if (!budgetYear) {
        return badRequest(c, 'budgetYear must be a 4-digit Thai fiscal year in 2565..2650');
      }

      const parsedPage = parsePageQuery(c.req.query('page'));
      if (!parsedPage.ok) {
        return badRequest(c, parsedPage.message);
      }

      const parsedTambons = parseTambonQuery(c.req.queries('tambon'));
      if (!parsedTambons.ok) {
        return badRequest(c, parsedTambons.message);
      }

      const parsedUnits = parseUnitQuery(c.req.queries('unit'));
      if (!parsedUnits.ok) {
        return badRequest(c, parsedUnits.message);
      }

      const parsedResult = parseResultFilterQuery(c.req.query('resultFilter'));
      if (!parsedResult.ok) {
        return badRequest(c, parsedResult.message);
      }

      const access = await resolveUserAccessScope(c.env.DB, user);
      const maskNames = !hasRole(user, ROLES.ADMIN);
      const result = await queryElderlyScreenedPage(c.env.DB, budgetYear, access.tambonScope, {
        page: parsedPage.value,
        tambonFilter: parsedTambons.value,
        resultFilter: parsedResult.value,
        maskNames,
        unitScope: access.unitScope,
        unitFilter: parsedUnits.value,
      });
      return c.json(result, 200);
    });
}
