/**
 * API types — matches Apps Script server-side response shapes.
 *
 * Keep in sync with:
 *   - src/ClientApi.gs (getBudgetYears, getTambons, getNcdsJson, getCarbJson, getElderlyJson, getElderlyScreened)
 *   - src/SyncApi.gs (getSyncStatus, runFetch)
 *   - src/UserAuth.gs (getMe, verifyGoogleToken)
 */

export type Role = 'SUPER_ADMIN' | 'UNIT_ADMIN' | 'STAFF'

export interface User {
  authorized: boolean
  email?: string
  role?: Role
  /** Tambon-based scoping. Comma-separated for multi-tambon. */
  tambon?: string
}

export interface MetaInfo {
  updatedAt: string
  lastStatus: string
  lastRun?: string
}

export interface NcdsRecord {
  unit_code?: string  // legacy — present in old data, absent in new syncs (v5.6+)
  'คำนำหน้า'?: string
  'ชื่อ-นามสกุล': string
  'ตำบล': string
  'สังกัดหน่วยบริการ'?: string
  [key: string]: string | number | null | undefined
}

export interface BudgetYearsResponse {
  currentBudgetYear: string
  defaultBudgetYear: string
  availableYears: string[]
  syncedYears: string[]
  error?: string
}

export interface TambonsResponse {
  budgetYear?: string
  tambons: string[]
  error?: string
}

export interface NcdsResponse {
  budgetYear?: string
  updatedAt: string
  lastStatus: string
  total: number
  records: NcdsRecord[]
  error?: string
}

export type CarbResponse = NcdsResponse

export interface ElderlyWaitResponse {
  updatedAt: string
  lastStatus: string
  total: number
  records: NcdsRecord[]
  error?: string
}

export interface ElderlyScreenedSummary {
  normal: number
  risk: number
  tambons: Array<{ name: string; normal: number; risk: number }>
  dimCounts: Record<string, { total: number; risk: number }>
}

export interface ElderlyScreenedResponse {
  total: number
  updatedAt: string
  lastStatus: string
  summary: ElderlyScreenedSummary | null
  error?: string
}

export interface ElderlyJsonResponse {
  budgetYear?: string
  wait: ElderlyWaitResponse | { error: string }
  screened: ElderlyScreenedResponse
  /** Always-unfiltered list of tambon names — for dropdown population. */
  allTambons?: string[]
  error?: string
}

export interface ElderlyScreenedRecord {
  prefix: string
  name: string
  birth: string
  tambon: string
  screener: string
}

export interface ElderlyScreenedListResponse {
  budgetYear?: string
  records: ElderlyScreenedRecord[]
  total: number
  page: number
  pages: number
  error?: string
}

export interface SyncStatusResponse {
  budgetYear?: string
  currentBudgetYear?: string
  availableYears?: string[]
  syncedYears?: string[]
  NCDS?: MetaInfo
  CARB?: MetaInfo
  ELDERLY_WAIT?: MetaInfo
  ELDERLY_OK?: MetaInfo
  error?: string
}

export interface LogEntry {
  time: string
  msg: string
}

export interface RunFetchResponse {
  success: boolean
  budgetYear?: string
  logs: LogEntry[]
  error?: string
}

export interface VerifyTokenResponse {
  authorized: boolean
  sessionToken?: string
  email?: string
  role?: Role
  tambon?: string
  error?: string
}

export type ModuleKey = 'NCDS' | 'CARB' | 'ELDERLY_WAIT' | 'ELDERLY_OK' | 'ELDERLY' | 'ALL'
