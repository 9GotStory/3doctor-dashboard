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
export const MAX_PERSONAL_DETAIL_LIST_PAGES_PER_CALL = 5 as const;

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
  start: z.number().int().nonnegative().default(0),
  length: z.number().int().min(25).max(1000).default(500),
  maxModals: z
    .number()
    .int()
    .min(1)
    .max(MAX_PERSONAL_DETAIL_MODALS_PER_CALL)
    .default(DEFAULT_PERSONAL_DETAIL_MODALS_PER_CALL),
  maxListPages: z.number().int().min(1).max(MAX_PERSONAL_DETAIL_LIST_PAGES_PER_CALL).default(3),
  forceRefresh: z.boolean().default(false),
  refreshOlderThanDays: z.number().int().min(1).max(3650).optional(),
});

export const personalSyncDetailBatchResponseSchema = z.object({
  start: z.number().int().nonnegative(),
  nextStart: z.number().int().nonnegative(),
  recordsTotal: z.number().int().nonnegative(),
  listPagesScanned: z.number().int().nonnegative(),
  rowsScanned: z.number().int().nonnegative(),
  enrichedCount: z.number().int().nonnegative(),
  writtenCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  failedCount: z.number().int().nonnegative(),
  hasMore: z.boolean(),
  colo: z.string(),
});

export const personalHospcodeOptionSchema = z.object({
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
  hospcodes: z.array(personalHospcodeOptionSchema),
  unassignedHospcodeCount: z.number().int().nonnegative(),
  tambons: z.array(personalCountBucketSchema),
  statuses: z.array(personalCountBucketSchema),
  elderlyGroups: z.array(personalCountBucketSchema),
  oskStatuses: z.array(personalCountBucketSchema),
});

/**
 * Table row projection for `GET /api/personal`.
 * Intentionally carries `cidMasked` ONLY — never decrypted 13-digit national IDs.
 */
export const personalListItemSchema = z.object({
  personalId: z.string(),
  cidMasked: z.string(),
  hospcode: z.string(),
  unitName: z.string(),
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
  hospcode: z.string(),
  unitName: z.string(),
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
