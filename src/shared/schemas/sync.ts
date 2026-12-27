import { z } from 'zod';
import {
  budgetYearInputSchema,
  budgetYearSchema,
  datasetModuleKeySchema,
  genericRecordSchema,
  sha256HexSchema,
  syncSourceSchema,
} from './common';
import { holdsNationalId } from '../pdpa';
import { metaInfoSchema } from './dashboard';

/**
 * Maximum rows allowed per `POST /api/sync/chunk` request.
 * Default chunk size is ~250 rows to stay safely under Cloudflare Workers Free
 * `10ms` CPU and D1 `db.batch()` limits.
 */
export const MAX_SYNC_CHUNK_ROWS = 500;

export const syncStatusResponseSchema = z.object({
  budgetYear: budgetYearSchema,
  currentBudgetYear: budgetYearSchema,
  availableYears: z.array(budgetYearSchema),
  syncedYears: z.array(budgetYearSchema),
  NCDS: metaInfoSchema.optional(),
  CARB: metaInfoSchema.optional(),
  ELDERLY_WAIT: metaInfoSchema.optional(),
  ELDERLY_OK: metaInfoSchema.optional(),
  error: z.string().optional(),
});

export const syncFetchRawRequestSchema = z.object({
  moduleKey: datasetModuleKeySchema,
  budgetYear: budgetYearInputSchema,
});

export const syncTouchRequestSchema = z.object({
  moduleKey: datasetModuleKeySchema,
  budgetYear: budgetYearInputSchema,
  contentHash: sha256HexSchema,
  source: syncSourceSchema.optional(),
  colo: z.string().max(16).optional(),
});

export const syncTouchResponseSchema = z.object({
  matched: z.boolean(),
  skipped: z.boolean(),
  budgetYear: budgetYearSchema,
  moduleKey: datasetModuleKeySchema,
  activeContentHash: z.string(),
  updatedAt: z.string().optional(),
  lastRun: z.string().optional(),
  lastStatus: z.string().optional(),
});

/**
 * The parser has cut every full national ID already, so one that is still there is a fault of the
 * client (ADR-0027, decision 5). The message names no value.
 */
const withoutNationalId = <T extends z.ZodType>(schema: T) =>
  schema.refine((value) => !holdsNationalId(value), {
    message: 'Request must not contain a full เลขบัตรประชาชน (13 digits)',
  });

export const syncStageRequestSchema = z.object({
  moduleKey: datasetModuleKeySchema,
  budgetYear: budgetYearInputSchema,
  contentHash: sha256HexSchema,
  expectedRows: z.number().int().nonnegative(),
  source: syncSourceSchema.optional(),
  colo: z.string().max(16).optional(),
  /** An operator has checked that the source really has fewer rows now (ADR-0024). */
  acceptFewerRows: z.boolean().optional(),
  /** An operator has checked that the source dropped a column that figures use (ADR-0027). */
  acceptMissingColumns: z.boolean().optional(),
  /** The lines above the header row. A client from before #183 sends neither these nor `headers`. */
  titleLines: withoutNationalId(z.array(z.string())).optional(),
  /** The name of every stored column, in the order of the file. */
  headers: withoutNationalId(z.array(z.string())).optional(),
  /** How many cells held a full national ID, which the parser cut to its first 8 digits. */
  cutIdCount: z.number().int().nonnegative().optional(),
});

export const syncStageResponseSchema = z.object({
  runId: z.string().min(1),
  budgetYear: budgetYearSchema,
  moduleKey: datasetModuleKeySchema,
  status: z.literal('staged'),
});

export const syncGenericChunkRowSchema = z
  .object({
    rowIndex: z.number().int().nonnegative(),
    tambon: z.string(),
    record: genericRecordSchema,
  })
  .strict();

/**
 * Strict relational row schema for `elderly_ok_records`.
 */
export const syncElderlyOkChunkRowSchema = z
  .object({
    rowIndex: z.number().int().nonnegative(),
    tambon: z.string(),
    prefix: z.string(),
    full_name: z.string(),
    birth_year_be: z.string(),
    summary_result: z.string(),
    screener: z.string(),
    dim1: z.string(),
    dim2: z.string(),
    dim3: z.string(),
    dim4: z.string(),
    dim5: z.string(),
    dim6: z.string(),
    dim7: z.string(),
    dim8: z.string(),
    dim9: z.string(),
    /** The whole source row. A client from before #182 does not send it. */
    record: genericRecordSchema.optional(),
  })
  .strict();

const genericChunkVariant = (moduleKey: 'NCDS' | 'CARB' | 'ELDERLY_WAIT') =>
  z.object({
    runId: z.string().min(1),
    moduleKey: z.literal(moduleKey),
    rows: z.array(withoutNationalId(syncGenericChunkRowSchema)).max(MAX_SYNC_CHUNK_ROWS),
  });

export const syncChunkRequestSchema = z.discriminatedUnion('moduleKey', [
  genericChunkVariant('NCDS'),
  genericChunkVariant('CARB'),
  genericChunkVariant('ELDERLY_WAIT'),
  z.object({
    runId: z.string().min(1),
    moduleKey: z.literal('ELDERLY_OK'),
    rows: z.array(withoutNationalId(syncElderlyOkChunkRowSchema)).max(MAX_SYNC_CHUNK_ROWS),
  }),
]);

export const syncChunkResponseSchema = z.object({
  runId: z.string().min(1),
  inserted: z.number().int().nonnegative(),
  receivedRows: z.number().int().nonnegative(),
});

export const syncCommitRequestSchema = z.object({
  runId: z.string().min(1),
});

export const syncCommitResponseSchema = z.object({
  runId: z.string().min(1),
  budgetYear: budgetYearSchema,
  moduleKey: datasetModuleKeySchema,
  rowCount: z.number().int().nonnegative(),
  contentHash: sha256HexSchema,
  updatedAt: z.string(),
  lastRun: z.string(),
  lastStatus: z.string(),
});

export const syncAbortRequestSchema = z.object({
  runId: z.string().min(1),
  reason: z.string().max(500).optional(),
});

export const syncAbortResponseSchema = z.object({
  runId: z.string().min(1),
  status: z.literal('aborted'),
});

export type SyncStatusResponse = z.infer<typeof syncStatusResponseSchema>;
export type SyncFetchRawRequest = z.infer<typeof syncFetchRawRequestSchema>;
export type SyncTouchRequest = z.infer<typeof syncTouchRequestSchema>;
export type SyncTouchResponse = z.infer<typeof syncTouchResponseSchema>;
export type SyncStageRequest = z.infer<typeof syncStageRequestSchema>;
export type SyncStageResponse = z.infer<typeof syncStageResponseSchema>;
export type SyncGenericChunkRow = z.infer<typeof syncGenericChunkRowSchema>;
export type SyncElderlyOkChunkRow = z.infer<typeof syncElderlyOkChunkRowSchema>;
export type SyncChunkRequest = z.infer<typeof syncChunkRequestSchema>;
export type SyncChunkResponse = z.infer<typeof syncChunkResponseSchema>;
export type SyncCommitRequest = z.infer<typeof syncCommitRequestSchema>;
export type SyncCommitResponse = z.infer<typeof syncCommitResponseSchema>;
export type SyncAbortRequest = z.infer<typeof syncAbortRequestSchema>;
export type SyncAbortResponse = z.infer<typeof syncAbortResponseSchema>;
