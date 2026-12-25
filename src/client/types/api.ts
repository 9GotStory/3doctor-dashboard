/**
 * Client API types — re-exports canonical Zod-derived contracts from `@shared/index`
 * alongside UI record shapes used by the feature dashboards and Sync Console.
 */

export type {
  AdminAreasResponse,
  AdminAuditLogItem,
  AdminAuditLogsResponse,
  AdminBulkAssignVillagesRequest,
  AdminCreateUnitRequest,
  AdminCreateUserRequest,
  AdminOverviewResponse,
  AdminSubdistrict,
  AdminUnitAreaSummary,
  AdminUnitItem,
  AdminUnitsResponse,
  AdminUnmappedHospcode,
  AdminUpdateUnitRequest,
  AdminUpdateUserRequest,
  AdminUpdateVillageRequest,
  AdminUserItem,
  AdminUsersResponse,
  AdminVillageItem,
  AuthLogoutResponse,
  AuthStartResponse,
  AuthUser,
  BudgetYearsResponse,
  DashboardOverviewResponse,
  DashboardOverviewTotals,
  DashboardOverviewUnitRow,
  DashboardTrendPoint,
  DashboardTrendsResponse,
  DashboardUnitDetailResponse,
  DashboardUnitOption,
  DashboardUnitsResponse,
  DatasetModuleKey,
  CarbSummaryResponse,
  NcdsLastYearResponse,
  ElderlyActionPlanResponse,
  ElderlyActionPlanScreenerRow,
  ElderlyActionPlanVillageRow,
  ElderlyScreenedListResponse,
  ElderlyScreenedRecord,
  ElderlyScreenedResponse,
  ElderlyScreenedSummary,
  ElderlyScreenedUnitStat,
  ElderlyWaitListResponse,
  ElderlyWaitVillageOption,
  MetaInfo,
  ModuleGroupKey,
  PersonalAnalyticsDiseaseRow,
  PersonalAnalyticsGroupRow,
  PersonalAnalyticsResponse,
  PersonalAnalyticsTotals,
  PersonalCountBucket,
  PersonalDetailResponse,
  PersonalDoctorGapFilter,
  PersonalHospcodeOption,
  PersonalListItem,
  PersonalListResponse,
  PersonalSummaryResponse,
  PersonalSyncDetailBatchRequest,
  PersonalSyncDetailBatchResponse,
  PersonalSyncListBatchRequest,
  PersonalSyncListBatchResponse,
  PersonalSyncStatusResponse,
  Role,
  SyncAbortRequest,
  SyncAbortResponse,
  SyncChunkRequest,
  SyncChunkResponse,
  SyncCommitRequest,
  SyncCommitResponse,
  SyncFetchRawRequest,
  SyncStageRequest,
  SyncStageResponse,
  SyncStatusResponse,
  SyncTouchRequest,
  SyncTouchResponse,
  TambonsResponse,
} from '@shared/index';

import type { AuthUser, ElderlyScreenedResponse, ModuleGroupKey, NcdsCare } from '@shared/index';

export type User = AuthUser;

export interface NcdsRecord {
  unit_code?: string;
  คำนำหน้า?: string;
  'ชื่อ-นามสกุล': string;
  ตำบล: string;
  สังกัดหน่วยบริการ?: string;
  [key: string]: string | number | boolean | null | undefined;
}

export interface NcdsResponse {
  budgetYear?: string;
  updatedAt: string;
  lastStatus: string;
  total: number;
  records: NcdsRecord[];
  error?: string;
  /** Counts from ฐานข้อมูล อสม.; `null` unless `careStatus` is `ok` (ADR-0017). */
  care?: NcdsCare | null;
  careStatus?: 'ok' | 'empty' | 'failed';
}

export type CarbResponse = Omit<NcdsResponse, 'care' | 'careStatus'>;

export interface ElderlyWaitResponse {
  updatedAt: string;
  lastStatus: string;
  total: number;
  records: NcdsRecord[];
  error?: string;
}

export interface ElderlyJsonResponse {
  budgetYear?: string;
  wait: ElderlyWaitResponse | { error: string };
  screened: ElderlyScreenedResponse;
  /** Always-unfiltered list of tambon names — for dropdown population. */
  allTambons?: string[];
  error?: string;
}

export interface LogEntry {
  time: string;
  msg: string;
}

export type ModuleKey = ModuleGroupKey;
