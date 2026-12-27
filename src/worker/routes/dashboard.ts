import {
  ELDERLY_DIMENSIONS,
  ELDERLY_LIST_GROUPS,
  UNIFORM_RESULTS,
  WORK_PERIODS,
  masksReportNames,
  MAX_TAMBON_FILTER_COUNT,
  MAX_UNIT_FILTER_COUNT,
  ROLES,
  SCREENER_HASH,
  type WorkPeriod,
} from '@shared/index';
import { Hono, type Context } from 'hono';
import { getAuthUser, requireAuth } from '../middleware/auth';
import { queryCarbSummary } from '../repositories/carb-summary';
import {
  importScreenerHmacKey,
  parseVillageFilterKey,
  queryBudgetYears,
  queryDashboardOverview,
  queryDashboardUnitDetail,
  queryDashboardUnits,
  queryElderlyActionPlan,
  queryElderlyOverview,
  queryElderlyScreenedPage,
  queryElderlyWaitPage,
  queryNcdsLastYear,
  queryNcdsRecords,
  queryTambons,
  resolveTargetBudgetYear,
  type ElderlyResultFilter,
  type ElderlyWaitSort,
} from '../repositories/dashboard';
import {
  queryElderlyPeople,
  queryElderlyPeopleExport,
  type ElderlyListFilter,
} from '../repositories/elderly-list';
import { queryElderlyResults } from '../repositories/elderly-results';
import { queryElderlySummary } from '../repositories/elderly-summary';
import { queryElderlyScreeners, queryElderlyVolunteers } from '../repositories/elderly-volunteers';
import { queryWorkByPeriod } from '../repositories/progress-snapshots';
import { queryUnitVolunteers, queryVolunteersStarted } from '../repositories/volunteers-started';
import { isServiceUnitInScope, resolveUserAccessScope } from '../services/unit-resolution';
import type { WorkerAppEnv, WorkerAppOptions } from '../types';
import {
  badRequest,
  missingSigningSecret,
  parseChoiceQuery,
  parsePageQuery,
  parseVillageQuery,
  resolveSigningSecret,
} from './request';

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

function parseWaitSortQuery(
  raw: string | undefined,
): { ok: true; value: ElderlyWaitSort } | { ok: false; message: string } {
  if (raw === undefined || raw === '') {
    return { ok: true, value: '' };
  }
  const trimmed = raw.trim();
  if (
    trimmed === 'name_asc' ||
    trimmed === 'name_desc' ||
    trimmed === 'tambon_asc' ||
    trimmed === 'tambon_desc'
  ) {
    return { ok: true, value: trimmed };
  }
  return { ok: false, message: 'sort must be name_asc, name_desc, tambon_asc, or tambon_desc' };
}

function parseScreenerHashQuery(
  raw: string | undefined,
): { ok: true; value: string } | { ok: false; message: string } {
  if (raw === undefined || raw === '') {
    return { ok: true, value: '' };
  }
  const trimmed = raw.trim().toLowerCase();
  if (!SCREENER_HASH.test(trimmed)) {
    return { ok: false, message: 'screenerHash must be a 32-character hex token' };
  }
  return { ok: true, value: trimmed };
}

function parsePeriodQuery(raw: string | undefined): WorkPeriod | null {
  if (!raw) return 7;
  return WORK_PERIODS.find((days) => String(days) === raw.trim()) ?? null;
}

/** Fiscal year, filters and access scope of the endpoints that match people (ADR-0020). */
async function readElderlyRequest(c: Context<WorkerAppEnv>, nowMs: number) {
  const budgetYear = await resolveTargetBudgetYear(c.env.DB, c.req.query('budgetYear'), nowMs);
  if (!budgetYear) {
    return {
      ok: false as const,
      message: 'budgetYear must be a 4-digit Thai fiscal year in 2565..2650',
    };
  }
  const tambons = parseTambonQuery(c.req.queries('tambon'));
  if (!tambons.ok) return tambons;
  const units = parseUnitQuery(c.req.queries('unit'));
  if (!units.ok) return units;

  const { tambonScope, unitScope } = await resolveUserAccessScope(c.env.DB, getAuthUser(c));
  return {
    ok: true as const,
    budgetYear,
    tambonScope,
    filter: { tambonFilter: tambons.value, unitScope, unitFilter: units.value },
  };
}

function parseElderlyListFilter(
  query: (name: string) => string | undefined,
): { ok: true; value: ElderlyListFilter } | { ok: false; message: string } {
  const group = parseChoiceQuery(query('group'), 'group', ELDERLY_LIST_GROUPS);
  if (!group.ok) return group;
  const village = parseVillageQuery(query('village'));
  if (!village.ok) return village;
  const dimension = parseChoiceQuery(
    query('dimension'),
    'dimension',
    ELDERLY_DIMENSIONS.map((_, i) => String(i + 1)),
  );
  if (!dimension.ok) return dimension;
  const search = query('search') ?? '';
  if (search.trim().length > 100) {
    return { ok: false, message: 'search query must be at most 100 characters' };
  }
  const flags = {
    riskLastYear: false,
    aged80: false,
    homebound: false,
    noLastYear: false,
    withoutUnit: false,
  };
  for (const name of Object.keys(flags) as (keyof typeof flags)[]) {
    const flag = parseChoiceQuery(query(name), name, ['1']);
    if (!flag.ok) return flag;
    flags[name] = flag.value !== null;
  }
  return {
    ok: true,
    value: {
      ...flags,
      group: group.value,
      village: parseVillageFilterKey(village.value),
      dimension: dimension.value === null ? null : Number(dimension.value) - 1,
      search,
    },
  };
}

/** What both forms of the list of people read from a request: the page and the Excel file. */
async function readElderlyListRequest(c: Context<WorkerAppEnv>, nowMs: number) {
  const refuse = ({ message }: { message: string }) => ({
    ok: false as const,
    response: badRequest(c, message),
  });
  const request = await readElderlyRequest(c, nowMs);
  if (!request.ok) return refuse(request);
  const sort = parseWaitSortQuery(c.req.query('sort'));
  if (!sort.ok) return refuse(sort);
  const listFilter = parseElderlyListFilter((name) => c.req.query(name));
  if (!listFilter.ok) return refuse(listFilter);
  const screenerHash = parseScreenerHashQuery(c.req.query('screenerHash'));
  if (!screenerHash.ok) return refuse(screenerHash);
  const secret = screenerHash.value && resolveSigningSecret(c.env);
  if (secret === null) return { ok: false as const, response: missingSigningSecret(c) };

  const { budgetYear, tambonScope, filter } = request;
  return {
    ok: true as const,
    budgetYear,
    tambonScope,
    options: {
      ...filter,
      listFilter: listFilter.value,
      volunteer: secret
        ? { screenerHash: screenerHash.value, hmacKey: await importScreenerHmacKey(secret) }
        : null,
      sort: sort.value,
      maskNames: masksReportNames(getAuthUser(c)),
    },
  };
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
    .get('/dashboard/volunteers-started', staffAuth, async (c) => {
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
      const result = await queryVolunteersStarted(c.env.DB, budgetYear, access.tambonScope, {
        tambonFilter: parsedTambons.value,
        unitScope: access.unitScope,
        unitFilter: parsedUnits.value,
      });
      return c.json(result, 200);
    })
    .get('/dashboard/unit-volunteers', staffAuth, async (c) => {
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
      const unitCode = parsedUnits.ok && parsedUnits.value.length === 1 ? parsedUnits.value[0] : '';
      if (!unitCode) {
        return badRequest(c, 'unit must be exactly one unit code');
      }

      const access = await resolveUserAccessScope(c.env.DB, user);
      // The answer names people, so a unit out of scope is refused and not only left empty
      if (!(await isServiceUnitInScope(c.env.DB, unitCode, access))) {
        return c.json(
          { error: { code: 'FORBIDDEN', message: 'unit is not a service unit in your scope' } },
          403,
        );
      }
      const secret = resolveSigningSecret(c.env);
      if (!secret) return missingSigningSecret(c);

      const result = await queryUnitVolunteers(c.env.DB, budgetYear, unitCode, access.tambonScope, {
        tambonFilter: parsedTambons.value,
        unitScope: access.unitScope,
        screenerHmacKey: await importScreenerHmacKey(secret),
        maskNames: masksReportNames(user),
        nowMs: getNowMs(),
      });
      return c.json(result, 200);
    })
    .get('/dashboard/unit-detail', staffAuth, async (c) => {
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
      const unitCode = parsedUnits.ok && parsedUnits.value.length === 1 ? parsedUnits.value[0] : '';
      if (!unitCode) {
        return badRequest(c, 'unit must be exactly one unit code');
      }

      const access = await resolveUserAccessScope(c.env.DB, user);
      const result = await queryDashboardUnitDetail(
        c.env.DB,
        budgetYear,
        unitCode,
        access.tambonScope,
        { tambonFilter: parsedTambons.value, unitScope: access.unitScope },
      );
      return c.json(result, 200);
    })
    .get('/dashboard/trends', staffAuth, async (c) => {
      const user = getAuthUser(c);
      const budgetYear = await resolveTargetBudgetYear(
        c.env.DB,
        c.req.query('budgetYear'),
        getNowMs(),
      );
      if (!budgetYear) {
        return badRequest(c, 'budgetYear must be a 4-digit Thai fiscal year in 2565..2650');
      }

      const days = parsePeriodQuery(c.req.query('days'));
      if (!days) {
        return badRequest(c, `days must be one of ${WORK_PERIODS.join(', ')}`);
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
      const result = await queryWorkByPeriod(c.env.DB, budgetYear, access.tambonScope, {
        days,
        tambonFilter: parsedTambons.value,
        unitScope: access.unitScope,
        unitFilter: parsedUnits.value,
        nowMs: getNowMs(),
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
      const result = await queryNcdsRecords(c.env.DB, budgetYear, access.tambonScope, {
        maskNames: masksReportNames(user),
        tambonFilter: parsedTambons.value,
        unitScope: access.unitScope,
        unitFilter: parsedUnits.value,
        withCare: c.req.query('care') === '1',
      });
      return c.json(result, 200);
    })
    .get('/ncds/last-year', staffAuth, async (c) => {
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

      const access = await resolveUserAccessScope(c.env.DB, getAuthUser(c));
      const result = await queryNcdsLastYear(c.env.DB, budgetYear, access.tambonScope, {
        tambonFilter: parsedTambons.value,
        unitScope: access.unitScope,
        unitFilter: parsedUnits.value,
      });
      return c.json(result, 200);
    })
    .get('/carb/summary', staffAuth, async (c) => {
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

      const access = await resolveUserAccessScope(c.env.DB, getAuthUser(c));
      const result = await queryCarbSummary(c.env.DB, budgetYear, access.tambonScope, {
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
      const result = await queryElderlyOverview(c.env.DB, budgetYear, access.tambonScope, {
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
      const result = await queryElderlyScreenedPage(c.env.DB, budgetYear, access.tambonScope, {
        page: parsedPage.value,
        tambonFilter: parsedTambons.value,
        resultFilter: parsedResult.value,
        maskNames: masksReportNames(user),
        unitScope: access.unitScope,
        unitFilter: parsedUnits.value,
      });
      return c.json(result, 200);
    })
    .get('/elderly/wait', staffAuth, async (c) => {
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

      const parsedSort = parseWaitSortQuery(c.req.query('sort'));
      if (!parsedSort.ok) {
        return badRequest(c, parsedSort.message);
      }

      const parsedScreenerHash = parseScreenerHashQuery(c.req.query('screenerHash'));
      if (!parsedScreenerHash.ok) {
        return badRequest(c, parsedScreenerHash.message);
      }

      const rawSearch = (c.req.query('search') ?? '').trim();
      if (rawSearch.length > 100) {
        return badRequest(c, 'search query must be at most 100 characters');
      }

      const parsedVillage = parseVillageQuery(c.req.query('village'));
      if (!parsedVillage.ok) {
        return badRequest(c, parsedVillage.message);
      }

      let screenerHmacKey: CryptoKey | undefined;
      if (parsedScreenerHash.value) {
        const secret = resolveSigningSecret(c.env);
        if (!secret) {
          return missingSigningSecret(c);
        }
        screenerHmacKey = await importScreenerHmacKey(secret);
      }

      const access = await resolveUserAccessScope(c.env.DB, user);
      const result = await queryElderlyWaitPage(c.env.DB, budgetYear, access.tambonScope, {
        page: parsedPage.value,
        tambonFilter: parsedTambons.value,
        unitScope: access.unitScope,
        unitFilter: parsedUnits.value,
        villageFilter: parsedVillage.value || undefined,
        screenerHash: parsedScreenerHash.value || undefined,
        screenerHmacKey,
        search: rawSearch || undefined,
        sort: parsedSort.value,
        maskNames: masksReportNames(user),
      });
      return c.json(result, 200);
    })
    .get('/elderly/action-plan', staffAuth, async (c) => {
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

      const secret = resolveSigningSecret(c.env);
      if (!secret) {
        return missingSigningSecret(c);
      }
      const screenerHmacKey = await importScreenerHmacKey(secret);

      const access = await resolveUserAccessScope(c.env.DB, user);
      const result = await queryElderlyActionPlan(c.env.DB, budgetYear, access.tambonScope, {
        tambonFilter: parsedTambons.value,
        unitScope: access.unitScope,
        unitFilter: parsedUnits.value,
        screenerHmacKey,
        maskNames: masksReportNames(user),
      });
      return c.json(result, 200);
    })
    .get('/elderly/summary', staffAuth, async (c) => {
      const request = await readElderlyRequest(c, getNowMs());
      if (!request.ok) return badRequest(c, request.message);
      const { budgetYear, tambonScope, filter } = request;
      return c.json(await queryElderlySummary(c.env.DB, budgetYear, tambonScope, filter), 200);
    })
    .get('/elderly/results', staffAuth, async (c) => {
      const request = await readElderlyRequest(c, getNowMs());
      if (!request.ok) return badRequest(c, request.message);
      const { budgetYear, tambonScope, filter } = request;
      return c.json(await queryElderlyResults(c.env.DB, budgetYear, tambonScope, filter), 200);
    })
    .get('/elderly/volunteers', staffAuth, async (c) => {
      const request = await readElderlyRequest(c, getNowMs());
      if (!request.ok) return badRequest(c, request.message);

      const secret = resolveSigningSecret(c.env);
      if (!secret) return missingSigningSecret(c);

      const { budgetYear, tambonScope, filter } = request;
      const result = await queryElderlyVolunteers(c.env.DB, budgetYear, tambonScope, {
        ...filter,
        screenerHmacKey: await importScreenerHmacKey(secret),
        maskNames: masksReportNames(getAuthUser(c)),
      });
      return c.json(result, 200);
    })
    .get('/elderly/screeners', staffAuth, async (c) => {
      const request = await readElderlyRequest(c, getNowMs());
      if (!request.ok) return badRequest(c, request.message);
      const page = parsePageQuery(c.req.query('page'));
      if (!page.ok) return badRequest(c, page.message);
      const uniform = parseChoiceQuery(c.req.query('result'), 'result', UNIFORM_RESULTS);
      if (!uniform.ok) return badRequest(c, uniform.message);

      const secret = resolveSigningSecret(c.env);
      if (!secret) return missingSigningSecret(c);

      const { budgetYear, tambonScope, filter } = request;
      const result = await queryElderlyScreeners(c.env.DB, budgetYear, tambonScope, {
        ...filter,
        result: uniform.value,
        page: page.value,
        screenerHmacKey: await importScreenerHmacKey(secret),
        maskNames: masksReportNames(getAuthUser(c)),
      });
      return c.json(result, 200);
    })
    .get('/elderly/people', staffAuth, async (c) => {
      const request = await readElderlyListRequest(c, getNowMs());
      if (!request.ok) return request.response;
      const page = parsePageQuery(c.req.query('page'));
      if (!page.ok) return badRequest(c, page.message);
      const { budgetYear, tambonScope, options } = request;
      return c.json(
        await queryElderlyPeople(c.env.DB, budgetYear, tambonScope, {
          ...options,
          page: page.value,
        }),
        200,
      );
    })
    .get('/elderly/people/export', staffAuth, async (c) => {
      const request = await readElderlyListRequest(c, getNowMs());
      if (!request.ok) return request.response;
      const { budgetYear, tambonScope, options } = request;
      return c.json(
        await queryElderlyPeopleExport(c.env.DB, budgetYear, tambonScope, options),
        200,
      );
    });
}
