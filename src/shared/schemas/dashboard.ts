import { z } from 'zod';
import { CARB_COVERAGE_BANDS, CARB_STATUS_COLUMNS } from '../carb-stage';
import {
  ELDERLY_AGE_BANDS,
  ELDERLY_DIMENSIONS,
  ELDERLY_GROUPS,
  RISK_SHARE_BINS,
  SCREENER_HASH,
  SCREENER_STATES,
  UNIFORM_RESULTS,
} from '../elderly-screening';
import { NCDS_STATUS_COLUMNS, TOP_CITIZENS_BIN } from '../ncds-stage';
import { budgetYearSchema, genericRecordSchema } from './common';

/** Names of the columns that came or went with a source file (ADR-0027, decision 7). */
export const columnChangesSchema = z.object({
  added: z.array(z.string()),
  removed: z.array(z.string()),
});
export type ColumnChanges = z.infer<typeof columnChangesSchema>;

export const metaInfoSchema = z.object({
  updatedAt: z.string(),
  lastStatus: z.string(),
  lastRun: z.string().optional(),
  rowCount: z.number().int().nonnegative().optional(),
  contentHash: z.string().optional(),
  /** How many cells of the file in use held a full national ID, which was cut (ADR-0027). */
  cutIdCount: z.number().int().nonnegative().optional(),
  /** What the file in use changed. Absent when there is nothing to report. */
  columnChanges: columnChangesSchema.optional(),
});

export const budgetYearsResponseSchema = z.object({
  currentBudgetYear: budgetYearSchema,
  defaultBudgetYear: budgetYearSchema,
  availableYears: z.array(budgetYearSchema),
  syncedYears: z.array(budgetYearSchema),
  error: z.string().optional(),
});

export const tambonsResponseSchema = z.object({
  budgetYear: budgetYearSchema.optional(),
  tambons: z.array(z.string()),
  error: z.string().optional(),
});

/**
 * Counts that describe the people one volunteer looks after, from the 3-doctor registry
 * (ADR-0017). Never a citizen, and never a registry row.
 */
export const volunteerCareSchema = z.object({
  /** The village where most of these people live. */
  village: z.object({
    tambon: z.string(),
    villageNo: z.number().int().positive(),
    villageName: z.string(),
  }),
  people: z.number().int().positive(),
  aged35To59: z.number().int().nonnegative(),
  aged60Plus: z.number().int().nonnegative(),
  chronicDisease: z.number().int().nonnegative(),
  /** Elderly people recorded as homebound or bedridden. */
  homebound: z.number().int().nonnegative(),
  oskMembers: z.number().int().nonnegative(),
});

/** Volunteers with one kind of person in their care, and how many did the related NCDs item. */
const relatedWorkSchema = z.object({
  volunteers: z.number().int().nonnegative(),
  done: z.number().int().nonnegative(),
});

export const volunteerCareSummarySchema = volunteerCareSchema
  .omit({ village: true, people: true })
  .extend({
    volunteers: z.number().int().nonnegative(),
    /** Volunteers without care counts. They stay in every volunteer total. */
    unmatched: z.number().int().nonnegative(),
    people: z.number().int().nonnegative(),
    adviceForChronicDisease: relatedWorkSchema,
    homeVisitForHomebound: relatedWorkSchema,
    oskBuiltWithMembers: relatedWorkSchema,
  });

export const ncdsCareSchema = z.object({
  /** When registry details were last refreshed; `null` when unknown. */
  registryUpdatedAt: z.string().nullable(),
  /** One entry per item of `records`, in the same order; `null` for an unmatched volunteer. */
  volunteers: z.array(volunteerCareSchema.nullable()),
  totals: volunteerCareSummarySchema,
  units: z.array(volunteerCareSummarySchema.extend({ unitCode: z.string() })),
});

export const ncdsResponseSchema = z.object({
  budgetYear: budgetYearSchema.optional(),
  updatedAt: z.string(),
  lastStatus: z.string(),
  total: z.number().int().nonnegative(),
  records: z.array(genericRecordSchema),
  error: z.string().optional(),
  /** Only with `?care=1`; `null` unless `careStatus` is `ok`. */
  care: ncdsCareSchema.nullable().optional(),
  /** `empty`: the registry has nobody in the units on view. `failed`: it could not be read. */
  careStatus: z.enum(['ok', 'empty', 'failed']).optional(),
});

/** `GET /api/ncds/last-year`: counts only; `null` when that year has no data in scope. */
export const ncdsLastYearResponseSchema = z.object({
  budgetYear: z.string(),
  lastYear: z
    .object({
      budgetYear: z.string(),
      total: z.number().int(),
      /** Volunteers who did each item, in the order of `NCDS_STATUS_COLUMNS`. */
      itemsDone: z.array(z.number().int()).length(6),
      /** Volunteers by citizens screened, as `countByCitizensScreened` returns them. */
      citizens: z.object({
        bins: z.array(z.number().int()).length(TOP_CITIZENS_BIN + 1),
        unstated: z.number().int(),
      }),
      complete: z.number().int(),
      /** Of `complete`: on the list of `budgetYear` too, in the same service unit. */
      completeStillListed: z.number().int(),
      /** Of `completeStillListed`: none of the six items done in `budgetYear`. */
      completeNotStarted: z.number().int(),
    })
    .nullable(),
});

const count = z.number().int().nonnegative();

/** One value per ขั้นของงานนับคาร์บ (`CARB_STAGES`). */
const perCarbStage = <T extends z.ZodType>(value: T) =>
  z.object({ notStarted: value, selfOnly: value, citizensOnly: value, complete: value });

const headCountsSchema = z.object({
  /** Volunteers by citizens counted for, as `binHeadCounts` returns them. */
  bins: z.array(count).length(TOP_CITIZENS_BIN + 1),
  /** The middle half of those who counted for anyone; `null` when nobody did. */
  middleHalf: z.object({ from: count, to: count }).nullable(),
});

/** Work of a group of volunteers in the fiscal year on view. */
const carbWorkSchema = z.object({
  volunteers: count,
  stages: perCarbStage(count),
  /** Sum of the head counts that the statuses state. */
  citizensCounted: count,
  /** Volunteers done with the citizens item whose status states no head count. */
  unstated: count,
});

const carbVillageSchema = carbWorkSchema.extend({
  tambon: z.string(),
  villageNo: z.number().int().positive(),
  villageName: z.string(),
  population: count,
});

/** Figures for the whole area on view, and again for each of its service units. */
const carbAreaSchema = carbWorkSchema.extend({
  /** Compared with the fiscal year before; `null` when that year was never synced. */
  yearOnYear: z
    .object({
      /** Not started, and with no row of that name to spare on last year's list of the tambon. */
      newNotStarted: count,
      /**
       * Volunteers matched one to one with a row of their unit last year, with a head count in both
       * years, by the stage they are in now. The others are in neither this nor `newNotStarted`.
       */
      returning: perCarbStage(
        z.object({
          volunteers: count,
          citizensCounted: count,
          citizensCountedLastYear: count,
          /** Citizens still missing for each of them to equal their own last year. */
          shortfall: count,
        }),
      ),
      /** Returning volunteers who count for citizens again, against their own last year. */
      ownPace: z.object({
        reached: count,
        half: count,
        under: count,
        citizensCounted: count,
        citizensCountedLastYear: count,
      }),
    })
    .nullable(),
  /** How the fiscal year before ended here; `null` when it has no volunteers in this area. */
  lastYear: z
    .object({
      volunteers: count,
      /** In the order of `CARB_STATUS_COLUMNS`. */
      itemsDone: z.array(count).length(2),
      citizensCounted: count,
      complete: count,
      /** Of `complete`: a volunteer of that name is on this year's list of the same unit. */
      completeStillListed: count,
      /** Of `completeStillListed`: neither item done this year. */
      completeNotStarted: count,
    })
    .nullable(),
  /** From the 3-doctor registry (ADR-0018); `null` when it has nobody here or cannot be read. */
  care: z
    .object({
      /**
       * Registry population of the villages in the area on view: a base to compare with, not a
       * target. It can be 0 when a tambon filter leaves a unit without a village.
       */
      population: count,
      /** Volunteers found in the registry, by stage, with the people in their care. */
      stages: perCarbStage(
        z.object({
          volunteers: count,
          people: count,
          diabetes: count,
          volunteersWithDiabetes: count,
          citizensCounted: count,
          /** People in care of volunteers whose status states a head count, 0 included. */
          peopleStated: count,
          /** Of those, how many the head counts cover: one volunteer cannot make up for another. */
          citizensReached: count,
        }),
      ),
      /** Volunteers who count for citizens, by share of the people in care (`CARB_COVERAGE_BANDS`). */
      coverage: z.array(count).length(CARB_COVERAGE_BANDS.length),
    })
    .nullable(),
});

/** `GET /api/carb/summary` (#93): counts only, never a volunteer, a citizen or a registry row. */
export const carbSummaryResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  updatedAt: z.string(),
  /** `null` when the fiscal year has no volunteers in scope. */
  total: carbAreaSchema
    .extend({
      citizens: headCountsSchema,
      citizensLastYear: headCountsSchema.nullable(),
    })
    .nullable(),
  units: z.array(
    carbAreaSchema.extend({
      /** Empty for volunteers whose service unit is unknown. */
      unitCode: z.string(),
      unitName: z.string(),
      villages: z.array(carbVillageSchema),
      /** Volunteers whose village is unknown: `volunteers` minus those in `villages`. */
      withoutVillage: carbWorkSchema,
    }),
  ),
  /** `null` when the registry was not read, because `total` is `null`. */
  careStatus: z.enum(['ok', 'empty', 'failed']).nullable(),
  registryUpdatedAt: z.string().nullable(),
});

export const elderlyWaitResponseSchema = z.object({
  updatedAt: z.string(),
  lastStatus: z.string(),
  total: z.number().int().nonnegative(),
  records: z.array(genericRecordSchema),
  error: z.string().optional(),
});

/** Most values one `tambon` / `unit` filter may hold, in API queries and in View Links. */
export const MAX_TAMBON_FILTER_COUNT = 50;
export const MAX_UNIT_FILTER_COUNT = 25;

export const dashboardUnitOptionSchema = z.object({
  code: z.string(),
  name: z.string(),
  tambon: z.string(),
  coveredTambons: z.array(z.string()),
  villageCount: z.number().int().nonnegative(),
});

export const dashboardUnitsResponseSchema = z.object({
  budgetYear: budgetYearSchema.optional(),
  tambons: z.array(z.string()),
  units: z.array(dashboardUnitOptionSchema),
  error: z.string().optional(),
});

/** A percentage, or `null` when no rows exist to compute it from: missing data is never `0`. */
const percentOrNoDataSchema = z.number().min(0).max(100).nullable();

/** อสม. who completed each item, in the order of the source columns. */
const doneCountsSchema = (items: number) => z.array(z.number().int().nonnegative()).length(items);

export const dashboardOverviewUnitRowSchema = z.object({
  unitCode: z.string(),
  unitName: z.string(),
  tambon: z.string(),
  coveredTambons: z.array(z.string()),
  villageCount: z.number().int().nonnegative(),
  ncdsTotal: z.number().int().nonnegative(),
  ncdsAvgPercent: percentOrNoDataSchema,
  ncdsDone: doneCountsSchema(6),
  ncdsNotStarted: z.number().int().nonnegative(),
  carbTotal: z.number().int().nonnegative(),
  carbAvgPercent: percentOrNoDataSchema,
  carbDone: doneCountsSchema(2),
  carbNotStarted: z.number().int().nonnegative(),
  elderlyScreened: z.number().int().nonnegative(),
  elderlyNormal: z.number().int().nonnegative(),
  elderlyRisk: z.number().int().nonnegative(),
  elderlyWait: z.number().int().nonnegative(),
  elderlyCoveragePercent: percentOrNoDataSchema,
  elderlyRiskPercent: percentOrNoDataSchema,
  isUnmapped: z.boolean().optional(),
});

export const dashboardOverviewTotalsSchema = z.object({
  unitCount: z.number().int().nonnegative(),
  villageCount: z.number().int().nonnegative(),
  ncdsTotal: z.number().int().nonnegative(),
  ncdsAvgPercent: percentOrNoDataSchema,
  ncdsDone: doneCountsSchema(6),
  ncdsNotStarted: z.number().int().nonnegative(),
  carbTotal: z.number().int().nonnegative(),
  carbAvgPercent: percentOrNoDataSchema,
  carbDone: doneCountsSchema(2),
  carbNotStarted: z.number().int().nonnegative(),
  elderlyScreened: z.number().int().nonnegative(),
  elderlyNormal: z.number().int().nonnegative(),
  elderlyRisk: z.number().int().nonnegative(),
  elderlyWait: z.number().int().nonnegative(),
  elderlyCoveragePercent: percentOrNoDataSchema,
  elderlyRiskPercent: percentOrNoDataSchema,
});

/** Date of the data in use, per synced module; `null` when that fiscal year has none. */
export const dashboardModuleUpdatedAtSchema = z.object({
  ncds: z.string().nullable(),
  carb: z.string().nullable(),
  elderlyWait: z.string().nullable(),
  elderlyOk: z.string().nullable(),
});

export const dashboardOverviewResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  updatedAt: z.string(),
  moduleUpdatedAt: dashboardModuleUpdatedAtSchema,
  totals: dashboardOverviewTotalsSchema,
  units: z.array(dashboardOverviewUnitRowSchema),
  error: z.string().optional(),
});

/** Counts behind one opened row of the Overview roster; never a person (#83). */
export const dashboardUnitDetailResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  unitCode: z.string(),
  /** Largest backlog first. `villageNo` is `null` for people whose record names no village. */
  waitVillages: z.array(
    z.object({
      tambon: z.string(),
      villageNo: z.number().int().positive().nullable(),
      villageName: z.string(),
      count: z.number().int().positive(),
    }),
  ),
  /** Citizens that volunteers reported; `null` when the year has no data for that job. */
  citizensScreened: z.number().int().nonnegative().nullable(),
  citizensInvited: z.number().int().nonnegative().nullable(),
  error: z.string().optional(),
});

const isoDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** The period that is the whole fiscal year, whatever its length. */
export const WHOLE_YEAR = 365;
export const WORK_PERIODS = [7, 30, 90, WHOLE_YEAR] as const;
export const workPeriodSchema = z.literal(WORK_PERIODS);

/** Work of one job, in people (elderly screened) or volunteers who have started (NCDs, CARB). */
export const jobWorkSchema = z.object({
  /** Done so far on the day `until`. */
  total: z.number().int().nonnegative(),
  /** The two recorded days that are compared. The same day when only one is recorded. */
  since: isoDaySchema,
  until: isoDaySchema,
  /** Added since the recorded day before, for every recorded day after `since`. Can be negative. */
  days: z.array(z.object({ date: isoDaySchema, added: z.number().int() })),
  /** Service units with this job on the day `until`. */
  units: z.array(
    z.object({
      unitCode: z.string(),
      unitName: z.string(),
      total: z.number().int().nonnegative(),
      added: z.number().int(),
      remaining: z.number().int().nonnegative(),
    }),
  ),
});

export const dashboardTrendsResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  days: workPeriodSchema,
  /** First and last day of the period, inside the fiscal year and not after today. */
  from: isoDaySchema,
  to: isoDaySchema,
  /** `null` = no recorded day. */
  jobs: z.object({
    elderly: jobWorkSchema.nullable(),
    ncds: jobWorkSchema.nullable(),
    carb: jobWorkSchema.nullable(),
  }),
  error: z.string().optional(),
});

export const elderlyScreenedTambonStatSchema = z.object({
  name: z.string(),
  normal: z.number().int().nonnegative(),
  risk: z.number().int().nonnegative(),
});

export const elderlyScreenedUnitStatSchema = z.object({
  unitCode: z.string(),
  unitName: z.string(),
  tambon: z.string(),
  screened: z.number().int().nonnegative(),
  normal: z.number().int().nonnegative(),
  risk: z.number().int().nonnegative(),
  wait: z.number().int().nonnegative(),
  coveragePercent: z.number().min(0).max(100),
  riskPercent: z.number().min(0).max(100),
  isUnmapped: z.boolean().optional(),
});

export const elderlyScreenedDimCountSchema = z.object({
  total: z.number().int().nonnegative(),
  risk: z.number().int().nonnegative(),
});

export const elderlyScreenedSummarySchema = z.object({
  normal: z.number().int().nonnegative(),
  risk: z.number().int().nonnegative(),
  tambons: z.array(elderlyScreenedTambonStatSchema),
  units: z.array(elderlyScreenedUnitStatSchema).optional(),
  dimCounts: z.record(z.string(), elderlyScreenedDimCountSchema),
});

export const elderlyScreenedResponseSchema = z.object({
  total: z.number().int().nonnegative(),
  updatedAt: z.string(),
  lastStatus: z.string(),
  summary: elderlyScreenedSummarySchema.nullable(),
  error: z.string().optional(),
});

export const elderlyJsonResponseSchema = z.object({
  budgetYear: budgetYearSchema.optional(),
  wait: z.union([elderlyWaitResponseSchema, z.object({ error: z.string() })]),
  screened: elderlyScreenedResponseSchema,
  allTambons: z.array(z.string()).optional(),
  error: z.string().optional(),
});

export const elderlyScreenedRecordSchema = z.object({
  prefix: z.string(),
  name: z.string(),
  birth: z.string(),
  tambon: z.string(),
  screener: z.string(),
  unitCode: z.string().optional(),
  unitName: z.string().optional(),
});

export const elderlyWaitVillageOptionSchema = z.object({
  key: z.string(),
  label: z.string(),
  tambon: z.string(),
  villageNo: z.number().int().nonnegative(),
  villageName: z.string(),
  count: z.number().int().nonnegative(),
});

export const elderlyWaitListResponseSchema = z.object({
  budgetYear: budgetYearSchema.optional(),
  updatedAt: z.string(),
  lastStatus: z.string(),
  records: z.array(genericRecordSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pages: z.number().int().nonnegative(),
  villages: z.array(elderlyWaitVillageOptionSchema),
  error: z.string().optional(),
});

/** One value per number of jobs started, from none to all three. */
const perJobsStarted = z.tuple([count, count, count, count]);

const volunteersStartedSchema = z.object({
  volunteers: perJobsStarted,
  /** Elderly people waiting to be screened, by the jobs that their อสม. has started. */
  waiting: perJobsStarted,
  /**
   * People waiting without a known อสม.: no name, a name that is not on the reports of the area, or
   * one that several อสม. share.
   */
  waitingUnmatched: count,
});

/** `GET /api/dashboard/volunteers-started` (ADR-0025): counts only, never a name. */
export const volunteersStartedResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  /** With rows of no service unit; `null` when one of the three jobs has no data for the year. */
  total: volunteersStartedSchema.nullable(),
  units: z.array(volunteersStartedSchema.extend({ unitCode: z.string(), unitName: z.string() })),
});

/**
 * An อสม. in a URL, in place of the name (ADR-0011). The token of a work sheet covers one spelling
 * of the name, the one of the list of people every spelling (ADR-0026).
 */
const screenerHashSchema = z.string().regex(SCREENER_HASH);

/** Positions in the status columns of a job, in the order of the source. */
const itemPositions = (columns: readonly string[]) =>
  z.array(
    z
      .number()
      .int()
      .min(0)
      .max(columns.length - 1),
  );

const itemsStep = (columns: readonly string[]) =>
  z.object({ kind: z.literal('items'), items: itemPositions(columns).min(1) });

/** ขั้นต่อไป of each job (ADR-0028); `null` when nothing is left, not known or the year has ended. */
const nextStepsSchema = z.object({
  ncds: itemsStep(NCDS_STATUS_COLUMNS).nullable(),
  carb: itemsStep(CARB_STATUS_COLUMNS).nullable(),
  elderly: z.object({ kind: z.literal('screen'), people: z.number().int().positive() }).nullable(),
});

/** One อสม. of a service unit, or several of one name whose work cannot be told apart. */
const unitVolunteerSchema = z.object({
  /** Prefix and name as the reports write them; empty for a row without a name. */
  name: z.string(),
  /** อสม. of this name in the area on view, as the bars count them. */
  people: z.number().int().positive(),
  /** อสม. of this name in the whole unit, also when a tambon is chosen. */
  sharedBy: z.number().int().positive(),
  /** Their main village today, from the registry; `null` when not matched safely (ADR-0017). */
  village: volunteerCareSchema.shape.village.nullable(),
  /** Of the six NCDs items. */
  ncdsDone: z.number().int().min(0).max(NCDS_STATUS_COLUMNS.length),
  /** Of the two นับคาร์บ items. */
  carbDone: z.number().int().min(0).max(CARB_STATUS_COLUMNS.length),
  /** Reports without this name in the unit: nothing is known of those items, which is not 0. */
  notOnReports: z.array(z.enum(['ncds', 'carb'])),
  /** NCDs items not done; `null` for a shared name, and for a name that is not on the report. */
  ncdsMissing: itemPositions(NCDS_STATUS_COLUMNS).nullable(),
  /** The same for the นับคาร์บ items. */
  carbMissing: itemPositions(CARB_STATUS_COLUMNS).nullable(),
  nextSteps: nextStepsSchema,
  /** Elderly people they screened, also in tambons that are not chosen. */
  screened: count,
  /** Elderly people waiting with them. Those of a shared name are in `waitingUnmatched`. */
  waiting: count,
  /** Opens the list of these people; `null` without anyone waiting. */
  screenerHash: screenerHashSchema.nullable(),
});

/** `GET /api/dashboard/unit-volunteers` (ADR-0026). Names follow ADR-0019. */
export const unitVolunteersResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  unitCode: z.string(),
  /** By the clock of the Worker. The page then says `ไม่ได้ทำ`, and there is no next step. */
  isYearEnded: z.boolean(),
  /**
   * Fewest jobs started first, then most people waiting; `null` when one of the three jobs has no
   * data for the year.
   */
  volunteers: z.array(unitVolunteerSchema).nullable(),
  /** People waiting without a known อสม., as in `volunteersStartedResponseSchema`. */
  waitingUnmatched: count,
  /** `null` when the registry was not read, because `volunteers` is `null`. */
  registryStatus: z.enum(['ok', 'empty', 'failed']).nullable(),
});

const elderlyCoverageSchema = z.object({ screened: count, waiting: count });

const elderlyVillageSchema = elderlyCoverageSchema.extend({
  /** Of `waiting`: in at least one priority group. */
  priority: count,
  /** Of `waiting`: aged 80 or over. */
  aged80: count,
  /** Volunteers responsible for the people waiting. */
  volunteers: count,
});

const elderlyStateSchema = elderlyCoverageSchema.extend({ volunteers: count });
const elderlyOutcomeSchema = z.object({ risk: count, normal: count, waiting: count });

/** Figures for the whole area on view, and again for each of its service units. */
const elderlyAreaSchema = elderlyCoverageSchema.extend({
  /** The screened people whose results are known, by the number of dimensions at risk. */
  groups: z.object({ normal: count, oneOrTwo: count, threeOrMore: count }),
  /** How the two fiscal years before ended, latest first. A year without both lists is left out. */
  finals: z.array(elderlyCoverageSchema.extend({ budgetYear: budgetYearSchema })).max(2),
  /** Volunteers by state, with the people they have screened and still wait for. */
  volunteers: z.object({
    finished: elderlyStateSchema,
    partWay: elderlyStateSchema,
    notStarted: elderlyStateSchema,
  }),
  /** How many volunteers have exactly `waiting` people left, from one upwards. */
  backlog: z.array(z.object({ waiting: count.positive(), volunteers: count.positive() })),
  /** People waiting whose row names no volunteer, or no service unit. */
  withoutVolunteer: count,
  /** Last year's result against this year's status; `null` when last year was never synced. */
  yearOnYear: z
    .object({
      /** `notListed`: on neither list of this year. */
      risk: elderlyOutcomeSchema.extend({ notListed: count }),
      normal: elderlyOutcomeSchema.extend({ notListed: count }),
      noResult: elderlyOutcomeSchema,
    })
    .nullable(),
  /** In the order of `ELDERLY_AGE_BANDS`. */
  ageBands: z.array(elderlyCoverageSchema).length(ELDERLY_AGE_BANDS.length),
  /** Under 60, or without a usable birth year. */
  ageOutside: elderlyCoverageSchema,
  /** People waiting who should be screened first. One person can be in several groups. */
  priority: z.object({
    /** At risk in at least one dimension last year; `null` when last year was never synced. */
    riskLastYear: z.object({ people: count, threeOrMore: count }).nullable(),
    aged80: z.object({ people: count, riskLastYear: count.nullable() }),
    /** ติดบ้าน or ติดเตียง; `null` without the registry. */
    homebound: count.nullable(),
    /** Each person once. */
    inAnyGroup: count,
  }),
  /** From the 3-doctor registry (ADR-0020); `null` when it is empty or cannot be read. */
  registry: z
    .object({
      dependency: z.object({
        social: elderlyCoverageSchema,
        homebound: elderlyCoverageSchema,
        bedridden: elderlyCoverageSchema,
        unspecified: elderlyCoverageSchema,
      }),
      sex: z.object({
        female: elderlyCoverageSchema,
        male: elderlyCoverageSchema,
        unspecified: elderlyCoverageSchema,
      }),
      /** People on either list who are not matched to one person in the registry. */
      unmatched: elderlyCoverageSchema,
      /** Aged 60 or over in the villages of the area. */
      aged60: count,
      /** Of `aged60`: on neither list. */
      notListed: count,
    })
    .nullable(),
});

/** `GET /api/elderly/summary` (#102): counts only, never a name or a registry row. */
export const elderlySummaryResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  updatedAt: z.string(),
  /** `null` when a list of the fiscal year was never synced, or nothing is in scope. */
  total: elderlyAreaSchema
    .extend({
      /** One point per day with a snapshot; `null` under a tambon filter, which snapshots lack. */
      trend: z.array(elderlyCoverageSchema.extend({ date: z.string() })).nullable(),
      quality: z.object({
        /** Rows that repeat a person already on the same list. */
        repeatedScreened: count,
        repeatedWaiting: count,
        /** People waiting who are on the screened list too. */
        onBothLists: count,
        /** Screened rows without a service unit. */
        withoutUnit: count,
        /** Screened rows summarised as at risk with no dimension at risk. */
        riskWithoutDimension: count,
        /** Screened rows with a dimension that holds neither of the two known results. */
        withoutDimensionResult: count,
      }),
    })
    .nullable(),
  units: z.array(
    elderlyAreaSchema.extend({
      /** Empty for people whose service unit is unknown. */
      unitCode: z.string(),
      unitName: z.string(),
      villages: z.array(
        elderlyVillageSchema.extend({
          tambon: z.string(),
          villageNo: z.number().int().positive(),
          villageName: z.string(),
          /**
           * Aged 60 or over in the registry and on neither list. `null` without the registry, or
           * when another unit owns the village.
           */
          notListed: count.nullable(),
        }),
      ),
      /** People whose village is unknown. */
      withoutVillage: elderlyVillageSchema,
    }),
  ),
  /** `null` when the registry was not read, because `total` is `null`. */
  registryStatus: z.enum(['ok', 'empty', 'failed']).nullable(),
  registryUpdatedAt: z.string().nullable(),
});

const elderlyVolunteerSchema = z.object({
  /**
   * Token of the work sheets and the waiting list (ADR-0011). It covers one spelling of the
   * name, the one of the waiting list if there is one.
   */
  screenerHash: screenerHashSchema,
  name: z.string(),
  unitCode: z.string(),
  unitName: z.string(),
  /** Where most of their people live; `null` when no village is known. */
  village: z
    .object({
      tambon: z.string(),
      villageNo: z.number().int().positive(),
      villageName: z.string(),
    })
    .nullable(),
});

/** `GET /api/elderly/volunteers` (#102). Names follow ADR-0019. */
export const elderlyVolunteersResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  updatedAt: z.string(),
  volunteers: z.array(
    elderlyVolunteerSchema.extend({
      ...elderlyCoverageSchema.shape,
      priority: count,
      state: z.enum(SCREENER_STATES),
    }),
  ),
  /** People waiting whose row names no volunteer or no unit, by the work sheet that holds them. */
  withoutVolunteer: z.array(
    elderlyVolunteerSchema.omit({ village: true }).extend({ waiting: count, priority: count }),
  ),
  registryStatus: z.enum(['ok', 'empty', 'failed']).nullable(),
});

/** People with either result in one dimension. Someone without a result there is in neither. */
const elderlyDimensionSchema = z.object({ risk: count, normal: count });
const elderlyUniformSchema = z.object({ volunteers: count, people: count });

const elderlyResultsAreaSchema = z.object({
  screened: count,
  /** In the order of `ELDERLY_DIMENSIONS`. */
  dimensions: z.array(elderlyDimensionSchema).length(ELDERLY_DIMENSIONS.length),
  /** The screened people whose results are known, by the number of dimensions at risk. */
  riskCounts: z.object({ none: count, one: count, two: count, threeOrMore: count }),
  screeners: z.object({
    /** Volunteers who screened at least one person. */
    all: count,
    /** Of `all`: with `MIN_COMPARED_PEOPLE` people or more whose results are known. */
    compared: count,
    /** Of `compared`: recorded nobody, or everyone, as at risk; and the people they screened. */
    uniform: z.object({ normal: elderlyUniformSchema, risk: elderlyUniformSchema }),
  }),
});

/** `GET /api/elderly/results` (#103): counts only, never a name or a registry row. */
export const elderlyResultsResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  updatedAt: z.string(),
  /** `null` when a list of the fiscal year was never synced, or nothing is in scope. */
  total: elderlyResultsAreaSchema
    .extend({
      /** One entry per dimension, in the order of `ELDERLY_DIMENSIONS`. */
      details: z
        .array(
          z.object({
            /** Everyone with a result last year; `null` when that year was never synced. */
            lastYear: elderlyDimensionSchema.nullable(),
            /** People screened in both years, by what became of a risk in this dimension. */
            sinceLastYear: z.object({ still: count, resolved: count, new: count }).nullable(),
            /** People matched to the registry; `null` without it. */
            sex: z
              .object({ female: elderlyDimensionSchema, male: elderlyDimensionSchema })
              .nullable(),
            /** In the order of `ELDERLY_AGE_BANDS`. */
            ageBands: z.array(elderlyDimensionSchema).length(ELDERLY_AGE_BANDS.length),
            /** People at risk here who are at risk in each dimension too; its own place is all. */
            together: z.array(count).length(ELDERLY_DIMENSIONS.length),
          }),
        )
        .length(ELDERLY_DIMENSIONS.length),
      /** Volunteers of `compared` by `getRiskShareBin`. */
      riskShares: z.array(count).length(RISK_SHARE_BINS),
    })
    .nullable(),
  /** Service units with somebody screened. */
  units: z.array(
    elderlyResultsAreaSchema.extend({
      /** Empty for people whose service unit is unknown. */
      unitCode: z.string(),
      unitName: z.string(),
    }),
  ),
  /** `null` when the registry was not read, because `total` is `null`. */
  registryStatus: z.enum(['ok', 'empty', 'failed']).nullable(),
});

/**
 * `GET /api/elderly/screeners` (#103): volunteers who recorded the same result for everyone they
 * screened, for a review with their service unit. Names follow ADR-0019.
 */
export const elderlyScreenersResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  updatedAt: z.string(),
  records: z.array(
    elderlyVolunteerSchema.extend({
      screened: count,
      atRisk: count,
      result: z.enum(UNIFORM_RESULTS),
    }),
  ),
  total: count,
  page: z.number().int().positive(),
  pages: count,
});

const elderlyPersonSchema = z.object({
  prefix: z.string(),
  name: z.string(),
  /** `null` without a usable birth year. */
  age: count.nullable(),
  unitCode: z.string(),
  unitName: z.string(),
  tambon: z.string(),
  /**
   * As the file of the screened list has it, which can be `-` or empty. `null` when the row was stored
   * without its source, and for a person who waits.
   */
  houseNumber: z.string().nullable(),
  /** From the file of the list. Without one there, that of the registry; `null` when neither says. */
  villageNo: z.number().int().positive().nullable(),
  villageName: z.string(),
  /** The screener, or the volunteer responsible while the person waits. */
  volunteer: z.string(),
  /** `null` when the person was screened and the results are not known. */
  group: z.enum(ELDERLY_GROUPS).nullable(),
  /** Dimensions at risk last year; `null` without a result. */
  lastYearRisks: count.nullable(),
  /** `null` when the registry does not say. */
  dependency: z.enum(['social', 'homebound', 'bedridden']).nullable(),
  /** In the order of `ELDERLY_DIMENSIONS`; `null` while the person waits. */
  results: z
    .array(z.enum(['risk', 'normal']).nullable())
    .length(ELDERLY_DIMENSIONS.length)
    .nullable(),
});

/** `GET /api/elderly/people` (#103): both lists of the fiscal year. Names follow ADR-0019. */
export const elderlyPeopleResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  updatedAt: z.string(),
  records: z.array(elderlyPersonSchema),
  total: count,
  page: z.number().int().positive(),
  pages: count,
  /** The อสม. of `screenerHash`; `null` without that filter, or when it matches nobody in scope. */
  volunteer: z.string().nullable(),
  /** Without last year's list the filters on it find nobody. */
  hasLastYear: z.boolean(),
  /** Unless `ok`, the filter on ติดบ้าน and ติดเตียง finds nobody. */
  registryStatus: z.enum(['ok', 'empty', 'failed']).nullable(),
});

/** `GET /api/elderly/people/export` (#107): the whole filtered list, for the Excel file. */
export const elderlyPeopleExportResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  updatedAt: z.string(),
  hasLastYear: z.boolean(),
  records: z.array(
    elderlyPersonSchema.extend({
      /** พ.ศ., from the screened list. The waiting list states an age only. */
      birthYear: z.number().int().nullable(),
      /** The row of the waiting list as `GET /api/elderly/wait` gives it. */
      source: genericRecordSchema.nullable(),
    }),
  ),
});

export const elderlyActionPlanVillageRowSchema = z.object({
  villageKey: z.string(),
  tambon: z.string(),
  villageNo: z.number().int().nonnegative(),
  villageName: z.string(),
  unitCode: z.string(),
  unitName: z.string(),
  waitCount: z.number().int().nonnegative(),
  screenerCount: z.number().int().nonnegative(),
});

export const elderlyActionPlanScreenerRowSchema = z.object({
  screenerHash: screenerHashSchema,
  screenerName: z.string(),
  unitCode: z.string(),
  unitName: z.string(),
  tambons: z.array(z.string()),
  villages: z.array(z.string()),
  waitCount: z.number().int().nonnegative(),
  screenedCount: z.number().int().nonnegative(),
  coveragePercent: z.number().min(0).max(100),
});

export const elderlyActionPlanResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  updatedAt: z.string(),
  totals: z.object({
    waitTotal: z.number().int().nonnegative(),
    screenedTotal: z.number().int().nonnegative(),
    villageCount: z.number().int().nonnegative(),
    screenerCount: z.number().int().nonnegative(),
  }),
  villages: z.array(elderlyActionPlanVillageRowSchema),
  screeners: z.array(elderlyActionPlanScreenerRowSchema),
  error: z.string().optional(),
});

export const elderlyScreenedListResponseSchema = z.object({
  budgetYear: budgetYearSchema.optional(),
  records: z.array(elderlyScreenedRecordSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pages: z.number().int().nonnegative(),
  error: z.string().optional(),
});

export type MetaInfo = z.infer<typeof metaInfoSchema>;
export type BudgetYearsResponse = z.infer<typeof budgetYearsResponseSchema>;
export type TambonsResponse = z.infer<typeof tambonsResponseSchema>;
export type DashboardUnitOption = z.infer<typeof dashboardUnitOptionSchema>;
export type DashboardUnitsResponse = z.infer<typeof dashboardUnitsResponseSchema>;
export type DashboardOverviewUnitRow = z.infer<typeof dashboardOverviewUnitRowSchema>;
export type DashboardOverviewTotals = z.infer<typeof dashboardOverviewTotalsSchema>;
export type DashboardOverviewResponse = z.infer<typeof dashboardOverviewResponseSchema>;
export type DashboardUnitDetailResponse = z.infer<typeof dashboardUnitDetailResponseSchema>;
export type WorkPeriod = z.infer<typeof workPeriodSchema>;
export type JobWork = z.infer<typeof jobWorkSchema>;
export type DashboardTrendsResponse = z.infer<typeof dashboardTrendsResponseSchema>;
export type VolunteersStarted = z.infer<typeof volunteersStartedSchema>;
export type VolunteersStartedResponse = z.infer<typeof volunteersStartedResponseSchema>;
export type NextSteps = z.infer<typeof nextStepsSchema>;
export type UnitVolunteersResponse = z.infer<typeof unitVolunteersResponseSchema>;
export type VolunteerCare = z.infer<typeof volunteerCareSchema>;
export type VolunteerCareSummary = z.infer<typeof volunteerCareSummarySchema>;
export type NcdsCare = z.infer<typeof ncdsCareSchema>;
export type NcdsResponse = z.infer<typeof ncdsResponseSchema>;
export type NcdsLastYearResponse = z.infer<typeof ncdsLastYearResponseSchema>;
export type CarbSummaryResponse = z.infer<typeof carbSummaryResponseSchema>;
export type ElderlySummaryResponse = z.infer<typeof elderlySummaryResponseSchema>;
export type ElderlySummaryUnit = ElderlySummaryResponse['units'][number];
export type ElderlyVolunteersResponse = z.infer<typeof elderlyVolunteersResponseSchema>;
export type ElderlyResultsResponse = z.infer<typeof elderlyResultsResponseSchema>;
export type ElderlyScreenersResponse = z.infer<typeof elderlyScreenersResponseSchema>;
export type ElderlyPeopleResponse = z.infer<typeof elderlyPeopleResponseSchema>;
export type ElderlyPeopleExportResponse = z.infer<typeof elderlyPeopleExportResponseSchema>;
export type CarbSummaryUnit = CarbSummaryResponse['units'][number];
export type ElderlyWaitResponse = z.infer<typeof elderlyWaitResponseSchema>;
export type ElderlyWaitVillageOption = z.infer<typeof elderlyWaitVillageOptionSchema>;
export type ElderlyWaitListResponse = z.infer<typeof elderlyWaitListResponseSchema>;
export type ElderlyActionPlanVillageRow = z.infer<typeof elderlyActionPlanVillageRowSchema>;
export type ElderlyActionPlanScreenerRow = z.infer<typeof elderlyActionPlanScreenerRowSchema>;
export type ElderlyActionPlanResponse = z.infer<typeof elderlyActionPlanResponseSchema>;
export type ElderlyScreenedUnitStat = z.infer<typeof elderlyScreenedUnitStatSchema>;
export type ElderlyScreenedSummary = z.infer<typeof elderlyScreenedSummarySchema>;
export type ElderlyScreenedResponse = z.infer<typeof elderlyScreenedResponseSchema>;
export type ElderlyJsonResponse = z.infer<typeof elderlyJsonResponseSchema>;
export type ElderlyScreenedRecord = z.infer<typeof elderlyScreenedRecordSchema>;
export type ElderlyScreenedListResponse = z.infer<typeof elderlyScreenedListResponseSchema>;
