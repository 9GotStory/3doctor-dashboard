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

export const personalSummaryResponseSchema = z.object({
  syncMeta: personalSyncStatusResponseSchema,
  /** People per service unit, resolved by village first (ADR-0021). */
  hospcodes: z.array(personalHospcodeOptionSchema),
  /** People whose service unit cannot be resolved. */
  unassignedHospcodeCount: z.number().int().nonnegative(),
  tambons: z.array(personalCountBucketSchema),
  statuses: z.array(personalCountBucketSchema),
  elderlyGroups: z.array(personalCountBucketSchema),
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

const personalUnitFields = {
  /** The unit code that the registry itself holds, which may be blank or that of another unit. */
  hospcode: z.string(),
  /** The resolved service unit, as the `hospcode` filter names it. Blank when there is none. */
  unitKey: z.string(),
  unitName: z.string(),
  /** The registry has no unit code, so the unit comes from the village alone. */
  unitFromVillage: z.boolean(),
};

/**
 * Table row projection for `GET /api/personal`.
 * Intentionally carries `cidMasked` ONLY — never decrypted 13-digit national IDs.
 */
export const personalListItemSchema = z.object({
  personalId: z.string(),
  cidMasked: z.string(),
  ...personalUnitFields,
  prefix: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  sex: z.string(),
  birthYearBe: z.string(),
  moo: z.string(),
  tambon: z.string(),
  listStatus: z.string(),
  elderlyGroup: z.string(),
  oskStatus: z.string(),
  diseaseCount: z.number().int().nonnegative(),
  detailSynced: z.boolean(),
  isActive: z.boolean(),
});

export const personalListResponseSchema = z.object({
  records: z.array(personalListItemSchema),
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
  ...personalUnitFields,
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

export const personalAnalyticsTotalsSchema = z.object({
  activeTotal: z.number().int().nonnegative(),
  detailSyncedTotal: z.number().int().nonnegative(),
  detailPendingTotal: z.number().int().nonnegative(),
  detailCoveragePercent: z.number().min(0).max(100),
  elderlySocial: z.number().int().nonnegative(),
  elderlyHome: z.number().int().nonnegative(),
  elderlyBedridden: z.number().int().nonnegative(),
  elderlyUnspecified: z.number().int().nonnegative(),
  oskMember: z.number().int().nonnegative(),
  oskNonMember: z.number().int().nonnegative(),
  withChronicDisease: z.number().int().nonnegative(),
  missingDoctor1: z.number().int().nonnegative(),
  missingDoctor2: z.number().int().nonnegative(),
  missingDoctor3: z.number().int().nonnegative(),
  missingAnyDoctor: z.number().int().nonnegative(),
});

export const personalAnalyticsDiseaseRowSchema = z.object({
  code: z.string(),
  label: z.string(),
  count: z.number().int().nonnegative(),
  percent: z.number().min(0).max(100),
});

export const personalAnalyticsGroupRowSchema = z.object({
  /** Value of the `hospcode` or `tambon` filter that lists the people of this row. */
  key: z.string(),
  label: z.string(),
  hospcode: z.string().optional(),
  total: z.number().int().nonnegative(),
  elderlySocial: z.number().int().nonnegative(),
  elderlyHome: z.number().int().nonnegative(),
  elderlyBedridden: z.number().int().nonnegative(),
  oskMember: z.number().int().nonnegative(),
  withChronicDisease: z.number().int().nonnegative(),
  missingDoctor1: z.number().int().nonnegative(),
  missingDoctor2: z.number().int().nonnegative(),
  missingDoctor3: z.number().int().nonnegative(),
  missingAnyDoctor: z.number().int().nonnegative(),
  isUnassigned: z.boolean().optional(),
});

export const personalAnalyticsResponseSchema = z.object({
  totals: personalAnalyticsTotalsSchema,
  diseases: z.array(personalAnalyticsDiseaseRowSchema),
  byUnit: z.array(personalAnalyticsGroupRowSchema),
  byTambon: z.array(personalAnalyticsGroupRowSchema),
});

export type PersonalDoctorGapFilter = z.infer<typeof personalDoctorGapFilterSchema>;
export type PersonalAnalyticsTotals = z.infer<typeof personalAnalyticsTotalsSchema>;
export type PersonalAnalyticsDiseaseRow = z.infer<typeof personalAnalyticsDiseaseRowSchema>;
export type PersonalAnalyticsGroupRow = z.infer<typeof personalAnalyticsGroupRowSchema>;
export type PersonalAnalyticsResponse = z.infer<typeof personalAnalyticsResponseSchema>;
export type PersonalSyncStatusResponse = z.infer<typeof personalSyncStatusResponseSchema>;
export type PersonalSyncListBatchRequest = z.infer<typeof personalSyncListBatchRequestSchema>;
export type PersonalSyncListBatchResponse = z.infer<typeof personalSyncListBatchResponseSchema>;
export type PersonalSyncDetailBatchRequest = z.infer<typeof personalSyncDetailBatchRequestSchema>;
export type PersonalSyncDetailBatchResponse = z.infer<typeof personalSyncDetailBatchResponseSchema>;
export type PersonalHospcodeOption = z.infer<typeof personalHospcodeOptionSchema>;
export type PersonalCountBucket = z.infer<typeof personalCountBucketSchema>;
export type PersonalSummaryResponse = z.infer<typeof personalSummaryResponseSchema>;
export type PersonalListItem = z.infer<typeof personalListItemSchema>;
export type PersonalListResponse = z.infer<typeof personalListResponseSchema>;
export type PersonalDetailResponse = z.infer<typeof personalDetailResponseSchema>;
