import { z } from 'zod';

/**
 * Shared Zod v4 schemas for the Personal Registry (`ทะเบียนประชากร`, ADR-0008):
 * - `/api/sync/personal/*` (`SUPER_ADMIN` / `SYNC_RUNNER_TOKEN` only)
 * - `/api/personal/*` (`SUPER_ADMIN` / `ADMIN` read-only)
 */

export const PERSONAL_PAGE_SIZE = 50 as const;
export const UNASSIGNED_HOSPCODE_FILTER = '__UNASSIGNED__' as const;
export const MAX_PERSONAL_LIST_PAGES_PER_CALL = 5 as const;
export const MAX_PERSONAL_DETAIL_MODALS_PER_CALL = 20 as const;
export const DEFAULT_PERSONAL_DETAIL_MODALS_PER_CALL = 15 as const;

export const personalSyncStatusResponseSchema = z.object({
  recordsTotal: z.number().int().nonnegative(),
  activeCount: z.number().int().nonnegative(),
  inactiveCount: z.number().int().nonnegative(),
  detailSyncedCount: z.number().int().nonnegative(),
  detailPendingCount: z.number().int().nonnegative(),
  hospcodeCount: z.number().int().nonnegative(),
  lastListSyncAt: z.string(),
  lastDetailSyncAt: z.string(),
  lastStatus: z.string(),
  lastColo: z.string(),
});

export const personalSyncListBatchRequestSchema = z.object({
  start: z.number().int().nonnegative().default(0),
  length: z.number().int().min(25).max(1000).default(500),
  maxPages: z.number().int().min(1).max(MAX_PERSONAL_LIST_PAGES_PER_CALL).default(3),
  scanId: z.string().min(1).max(80).optional(),
  /** Must be true ONLY for a full scan started from offset 0 to permit soft-deactivation. */
  fullScan: z.boolean().default(false),
});

export const personalSyncListBatchResponseSchema = z.object({
  scanId: z.string().min(1),
  start: z.number().int().nonnegative(),
  nextStart: z.number().int().nonnegative(),
  recordsTotal: z.number().int().nonnegative(),
  pagesFetched: z.number().int().nonnegative(),
  rowsScanned: z.number().int().nonnegative(),
  rowsWritten: z.number().int().nonnegative(),
  rowsSkipped: z.number().int().nonnegative(),
  deactivatedCount: z.number().int().nonnegative(),
  /** When the Worker stamped the rows of this batch, by its own clock. */
  syncedAt: z.iso.datetime(),
  completed: z.boolean(),
  hasMore: z.boolean(),
  colo: z.string(),
});

export const personalSyncDetailBatchRequestSchema = z.object({
  /** `nextStart` of the previous batch in the same run: how many failed people to skip. */
  start: z.number().int().nonnegative().default(0),
  maxModals: z
    .number()
    .int()
    .min(1)
    .max(MAX_PERSONAL_DETAIL_MODALS_PER_CALL)
    .default(DEFAULT_PERSONAL_DETAIL_MODALS_PER_CALL),
  refreshOlderThanDays: z.number().int().min(1).max(3650).optional(),
  /** Refreshes details fetched before this moment. Wins over `refreshOlderThanDays`. */
  refreshBefore: z.iso.datetime().optional(),
});

export const personalSyncDetailBatchResponseSchema = z.object({
  start: z.number().int().nonnegative(),
  nextStart: z.number().int().nonnegative(),
  enrichedCount: z.number().int().nonnegative(),
  writtenCount: z.number().int().nonnegative(),
  failedCount: z.number().int().nonnegative(),
  hasMore: z.boolean(),
  colo: z.string(),
});

/** Sent once, after the last batch of a refresh that scanned the whole list. */
export const personalSyncSnapshotRequestSchema = z.object({
  /** `syncedAt` of the first list batch of the refresh. */
  refreshStartedAt: z.iso.datetime(),
});

export const personalSyncSnapshotResponseSchema = z.object({
  /** `false`: the refresh did not reach everybody, so there is no snapshot of it. */
  saved: z.boolean(),
  /** Day in Thailand on which the refresh started, or empty. */
  snapshotDate: z.string(),
  /** Rows written, with the one for people without a unit. */
  unitCount: z.number().int().nonnegative(),
});

export const personalHospcodeOptionSchema = z.object({
  /** Value of the `hospcode` filter for this service unit: its 9-digit code, or its own code. */
  hospcode: z.string(),
  unitName: z.string(),
  count: z.number().int().nonnegative(),
});

export const personalCountBucketSchema = z.object({
  value: z.string(),
  count: z.number().int().nonnegative(),
});

/** People per service unit and per village, resolved by village first (ADR-0021). Never a name. */
const personalPlaceFields = {
  hospcodes: z.array(personalHospcodeOptionSchema),
  /** People whose service unit cannot be resolved. */
  unassignedHospcodeCount: z.number().int().nonnegative(),
  /** A village is there once for each unit of its people. */
  villages: z.array(
    z.object({
      tambon: z.string(),
      /** 0 when the registry has none. */
      villageNo: z.number().int().nonnegative(),
      /** Blank for a village that the master data does not have. */
      villageName: z.string(),
      /** As the `hospcode` filter names the unit. Blank when there is none. */
      unitKey: z.string(),
      count: z.number().int().nonnegative(),
    }),
  ),
};

/** `GET /api/personal/totals`: how many people the filters of the list leave, and where. */
export const personalTotalsResponseSchema = z.object({
  total: z.number().int().nonnegative(),
  ...personalPlaceFields,
});

export const personalSummaryResponseSchema = z.object({
  syncMeta: personalSyncStatusResponseSchema,
  ...personalPlaceFields,
  tambons: z.array(personalCountBucketSchema),
  statuses: z.array(personalCountBucketSchema),
  oskStatuses: z.array(personalCountBucketSchema),
  /** For the headline of the page. The counts of people are of those with details fetched. */
  headline: z.object({
    /** Villages of the district where somebody is registered. */
    villages: z.number().int().nonnegative(),
    withThreeDoctors: z.number().int().nonnegative(),
    /** Homebound or bedridden people. */
    dependents: z.number().int().nonnegative(),
    dependentsWithoutThreeDoctors: z.number().int().nonnegative(),
  }),
});

const personalUnitAndAgeFields = {
  /** The unit code that the registry itself holds, which may be blank or that of another unit. */
  hospcode: z.string(),
  /** The resolved service unit, as the `hospcode` filter names it. Blank when there is none. */
  unitKey: z.string(),
  unitName: z.string(),
  /** The registry has no unit code, so the unit comes from the village alone. */
  unitFromVillage: z.boolean(),
  /** In the year of the latest list sync. `null` without a birth year, or with an impossible one. */
  age: z.number().int().nonnegative().nullable(),
};

/**
 * Table row projection for `GET /api/personal`.
 * Intentionally carries `cidMasked` ONLY — never decrypted 13-digit national IDs.
 */
export const personalListItemSchema = z.object({
  personalId: z.string(),
  cidMasked: z.string(),
  ...personalUnitAndAgeFields,
  prefix: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  sex: z.string(),
  tambon: z.string(),
  /** 0 when the registry has none. */
  villageNo: z.number().int().nonnegative(),
  villageName: z.string(),
  elderlyGroup: z.string(),
  doctor1Name: z.string(),
  /** Doctors who are not recorded. Before the details arrive, all of them. */
  missingDoctors: z.array(z.union([z.literal(1), z.literal(2), z.literal(3)])),
  detailSynced: z.boolean(),
  isActive: z.boolean(),
});

export const personalListResponseSchema = z.object({
  records: z.array(personalListItemSchema),
  /** The year (พ.ศ.) that ages count in. */
  ageYear: z.number().int(),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pages: z.number().int().nonnegative(),
  pageSize: z.number().int().positive(),
});

/**
 * Full read-only detail projection for `GET /api/personal/:personalId`
 * (`SUPER_ADMIN` / `ADMIN` only, audit-logged via `VIEW_PERSONAL_DETAIL`).
 */
export const personalDetailResponseSchema = z.object({
  personalId: z.string(),
  cid: z.string(),
  cidMasked: z.string(),
  ...personalUnitAndAgeFields,
  prefix: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  sex: z.string(),
  birthDay: z.string(),
  birthMonth: z.string(),
  birthYearBe: z.string(),
  telephone: z.string(),
  address: z.string(),
  moo: z.string(),
  soi: z.string(),
  road: z.string(),
  tambon: z.string(),
  amphoe: z.string(),
  changwat: z.string(),
  listStatus: z.string(),
  doctor1Name: z.string(),
  doctor1Tel: z.string(),
  doctor1Cid: z.string(),
  doctor2Name: z.string(),
  doctor2Tel: z.string(),
  doctor3Name: z.string(),
  doctor3Tel: z.string(),
  elderlyGroup: z.string(),
  oskStatus: z.string(),
  diseases: z.array(z.string()),
  isActive: z.boolean(),
  listSyncedAt: z.string(),
  detailSyncedAt: z.string().nullable(),
});

export const PERSONAL_DOCTOR_GAP_FILTERS = [
  'missing_doctor1',
  'missing_doctor2',
  'missing_doctor3',
  'missing_any',
] as const;

export const personalDoctorGapFilterSchema = z.enum(PERSONAL_DOCTOR_GAP_FILTERS);

export type PersonalDoctorGapFilter = z.infer<typeof personalDoctorGapFilterSchema>;
export type PersonalSyncStatusResponse = z.infer<typeof personalSyncStatusResponseSchema>;
export type PersonalSyncListBatchRequest = z.infer<typeof personalSyncListBatchRequestSchema>;
export type PersonalSyncListBatchResponse = z.infer<typeof personalSyncListBatchResponseSchema>;
export type PersonalSyncDetailBatchRequest = z.infer<typeof personalSyncDetailBatchRequestSchema>;
export type PersonalSyncDetailBatchResponse = z.infer<typeof personalSyncDetailBatchResponseSchema>;
export type PersonalHospcodeOption = z.infer<typeof personalHospcodeOptionSchema>;
export type PersonalCountBucket = z.infer<typeof personalCountBucketSchema>;
export type PersonalSummaryResponse = z.infer<typeof personalSummaryResponseSchema>;
export type PersonalTotalsResponse = z.infer<typeof personalTotalsResponseSchema>;
export type PersonalListItem = z.infer<typeof personalListItemSchema>;
export type PersonalListResponse = z.infer<typeof personalListResponseSchema>;
export type PersonalDetailResponse = z.infer<typeof personalDetailResponseSchema>;
