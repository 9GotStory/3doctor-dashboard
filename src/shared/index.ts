/**
 * Shared isomorphic domain modules reused by Worker, React Client, and TH Sync Runner.
 *
 * NOTE (ADR-0007): `excel-parser.ts` (SheetJS runtime) is intentionally NOT re-exported
 * here so Cloudflare Worker bundles never pull SheetJS into the Workers Free (10ms CPU)
 * isolate. Import `@shared/excel-parser` directly from browser/CLI callers; type-only
 * exports are provided below.
 */
export const APP_VERSION = '6.4.0' as const;

export * from './auth';
export * from './budget-year';
export * from './carb-stage';
export * from './elderly-screening';
export * from './jobs-started';
export * from './ncds-stage';
export * from './next-step';
export * from './pdpa';
export * from './person-matching';
export * from './personal-crypto';
export * from './personal-parser';
export * from './personal-registry';
export * from './response-columns';
export * from './schemas';
export * from './source-columns';
export type {
  ElderlyOkDatasetRow,
  GenericDatasetRow,
  GenericModuleKey,
  ParsedElderlyOkResult,
  ParsedExcelResult,
  ParsedGenericExcelResult,
  RecordCellValue,
} from './excel-parser';
