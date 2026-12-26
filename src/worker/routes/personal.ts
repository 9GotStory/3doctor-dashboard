import {
  AGED60_WITHOUT_GROUP_FILTER,
  HOMEBOUND_OR_BEDRIDDEN_FILTER,
  isValidPersonalPiiKey,
  PERSONAL_AGE_BAND_KEYS,
  PERSONAL_DOCTOR_GAP_FILTERS,
  PERSONAL_ELDERLY_GROUPS,
  ROLES,
  VOLUNTEER_LOAD_KEYS,
} from '@shared/index';
import { Hono, type Context } from 'hono';
import { getAuthUser, requireAuth } from '../middleware/auth';
import { parseVillageFilterKey } from '../repositories/dashboard';
import {
  queryPersonalDetailById,
  queryPersonalListPage,
  queryPersonalSummary,
} from '../repositories/personal';
import {
  importVolunteerHmacKey,
  type PersonalFilterContext,
  type PersonalListFilters,
} from '../repositories/personal-filters';
import { queryPersonalCompleteness } from '../repositories/personal-completeness';
import { queryPersonalDoctors, queryPersonalVolunteers } from '../repositories/personal-doctors';
import { queryPersonalPopulation } from '../repositories/personal-population';
import { queryRegistrySnapshots } from '../repositories/personal-snapshots';
import { queryPersonalTotals } from '../repositories/personal-totals';
import { queryPersonalVulnerable } from '../repositories/personal-vulnerable';
import { appendAudit } from '../services/audit';
import type { WorkerAppEnv, WorkerAppOptions } from '../types';
import {
  badRequest,
  missingSigningSecret,
  parseChoiceQuery,
  parsePageQuery,
  parseVillageQuery,
  resolveSigningSecret,
} from './request';

/** Filters that count when their value is `1`. */
const FLAG_FILTERS = ['livingAlone', 'homeWithoutOsk', 'noPhone', 'noHospcode'] as const;

/** `elderlyGroup` takes the groups of the source and two filters that span more than one of them. */
const ELDERLY_GROUP_FILTERS = [
  ...PERSONAL_ELDERLY_GROUPS,
  HOMEBOUND_OR_BEDRIDDEN_FILTER,
  AGED60_WITHOUT_GROUP_FILTER,
];

/**
 * A value outside a fixed set is refused. Free values (tambon, status, disease and the like) are
 * matched as they are and find nobody when they are wrong. Neither ever shows more people.
 */
function parsePersonalListFilters(
  query: (name: string) => string | undefined,
): { ok: true; value: PersonalListFilters } | { ok: false; message: string } {
  // A value of spaces alone is a wrong value, not an absent one
  const text = (name: string) => query(name)?.trim() || query(name) || undefined;

  const page = parsePageQuery(query('page'));
  if (!page.ok) return page;
  const detailState = parseChoiceQuery(text('detailState'), 'detailState', [
    'all',
    'synced',
    'pending',
  ]);
  if (!detailState.ok) return detailState;
  const activeState = parseChoiceQuery(text('activeState'), 'activeState', [
    'active',
    'inactive',
    'all',
  ]);
  if (!activeState.ok) return activeState;
  const doctorGap = parseChoiceQuery(text('doctorGap'), 'doctorGap', PERSONAL_DOCTOR_GAP_FILTERS);
  if (!doctorGap.ok) return doctorGap;
  const ageBand = parseChoiceQuery(text('ageBand'), 'ageBand', PERSONAL_AGE_BAND_KEYS);
  if (!ageBand.ok) return ageBand;
  const elderlyGroup = parseChoiceQuery(
    text('elderlyGroup'),
    'elderlyGroup',
    ELDERLY_GROUP_FILTERS,
  );
  if (!elderlyGroup.ok) return elderlyGroup;
  const village = parseVillageQuery(text('village'));
  if (!village.ok) return village;
  const volunteer = text('volunteer');
  if (volunteer && !/^[0-9a-f]{32}$/.test(volunteer)) {
    return { ok: false, message: 'volunteer must be a 32-character hex token' };
  }
  const search = text('search');
  if (search && search.length > 100) {
    return { ok: false, message: 'search query must be at most 100 characters' };
  }
  const flags: Partial<Record<(typeof FLAG_FILTERS)[number], boolean>> = {};
  for (const name of FLAG_FILTERS) {
    const flag = parseChoiceQuery(text(name), name, ['1']);
    if (!flag.ok) return flag;
    flags[name] = flag.value !== null;
  }

  return {
    ok: true,
    value: {
      ...flags,
      page: page.value,
      hospcode: text('hospcode'),
      tambon: text('tambon'),
      village: parseVillageFilterKey(village.value),
      status: text('status'),
      ageBand: ageBand.value,
      elderlyGroup: elderlyGroup.value,
      oskStatus: text('oskStatus'),
      disease: text('disease'),
      doctorGap: doctorGap.value,
      volunteer,
      detailState: detailState.value ?? 'all',
      activeState: activeState.value ?? 'active',
      search,
    },
  };
}

/**
 * Read-only Personal Registry API (`/api/personal/*`, ADR-0008).
 * Strictly restricted to district-level roles (`SUPER_ADMIN` and `ADMIN`).
 * Zero mutation endpoints are exposed.
 */
export function createPersonalRoutes(options: WorkerAppOptions = {}) {
  const getNowMs = () => (options.now ? options.now() : Date.now());
  const districtAuth = requireAuth(ROLES.ADMIN, { now: options.now });

  /** Reads the filters of the list and answers with what `query` finds for them. */
  async function answerFiltered<T extends object>(
    c: Context<WorkerAppEnv>,
    query: (
      db: D1Database,
      filters: PersonalListFilters,
      context: Omit<PersonalFilterContext, 'units'>,
    ) => Promise<T>,
  ) {
    const filters = parsePersonalListFilters((name) => c.req.query(name));
    if (!filters.ok) return badRequest(c, filters.message);

    let volunteerHmacKey: CryptoKey | undefined;
    if (filters.value.volunteer) {
      const secret = resolveSigningSecret(c.env);
      if (!secret) return missingSigningSecret(c);
      volunteerHmacKey = await importVolunteerHmacKey(secret);
    }
    const result = await query(c.env.DB, filters.value, {
      nowMs: getNowMs(),
      piiKeyHex: c.env.PERSONAL_PII_KEY,
      volunteerHmacKey,
    });
    return c.json(result, 200);
  }

  return new Hono<WorkerAppEnv>()
    .get('/summary', districtAuth, async (c) => {
      const summary = await queryPersonalSummary(c.env.DB);
      return c.json(summary, 200);
    })
    .get('/vulnerable', districtAuth, async (c) =>
      c.json(await queryPersonalVulnerable(c.env.DB, getNowMs()), 200),
    )
    .get('/population', districtAuth, async (c) =>
      c.json(await queryPersonalPopulation(c.env.DB, getNowMs()), 200),
    )
    .get('/doctors', districtAuth, async (c) =>
      c.json(await queryPersonalDoctors(c.env.DB, getNowMs()), 200),
    )
    .get('/completeness', districtAuth, async (c) =>
      c.json(await queryPersonalCompleteness(c.env.DB, getNowMs()), 200),
    )
    .get('/snapshots', districtAuth, async (c) =>
      c.json(await queryRegistrySnapshots(c.env.DB), 200),
    )
    .get('/volunteers', districtAuth, async (c) => {
      const page = parsePageQuery(c.req.query('page'));
      if (!page.ok) return badRequest(c, page.message);
      const load = parseChoiceQuery(c.req.query('load'), 'load', VOLUNTEER_LOAD_KEYS);
      if (!load.ok) return badRequest(c, load.message);
      const secret = resolveSigningSecret(c.env);
      if (!secret) return missingSigningSecret(c);

      const result = await queryPersonalVolunteers(
        c.env.DB,
        getNowMs(),
        { page: page.value, hospcode: c.req.query('hospcode')?.trim(), load: load.value },
        await importVolunteerHmacKey(secret),
      );
      return c.json(result, 200);
    })
    .get('/totals', districtAuth, (c) => answerFiltered(c, queryPersonalTotals))
    .get('/', districtAuth, (c) => answerFiltered(c, queryPersonalListPage))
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

      const detail = await queryPersonalDetailById(c.env.DB, personalId, piiKey, getNowMs());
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
