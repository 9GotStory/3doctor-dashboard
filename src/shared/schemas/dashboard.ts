import { z } from 'zod';
import { budgetYearSchema, genericRecordSchema } from './common';

export const metaInfoSchema = z.object({
  updatedAt: z.string(),
  lastStatus: z.string(),
  lastRun: z.string().optional(),
  rowCount: z.number().int().nonnegative().optional(),
  contentHash: z.string().optional(),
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

export const ncdsResponseSchema = z.object({
  budgetYear: budgetYearSchema.optional(),
  updatedAt: z.string(),
  lastStatus: z.string(),
  total: z.number().int().nonnegative(),
  records: z.array(genericRecordSchema),
  error: z.string().optional(),
});

export const carbResponseSchema = ncdsResponseSchema;

export const elderlyWaitResponseSchema = z.object({
  updatedAt: z.string(),
  lastStatus: z.string(),
  total: z.number().int().nonnegative(),
  records: z.array(genericRecordSchema),
  error: z.string().optional(),
});

export const elderlyScreenedTambonStatSchema = z.object({
  name: z.string(),
  normal: z.number().int().nonnegative(),
  risk: z.number().int().nonnegative(),
});

export const elderlyScreenedDimCountSchema = z.object({
  total: z.number().int().nonnegative(),
  risk: z.number().int().nonnegative(),
});

export const elderlyScreenedSummarySchema = z.object({
  normal: z.number().int().nonnegative(),
  risk: z.number().int().nonnegative(),
  tambons: z.array(elderlyScreenedTambonStatSchema),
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
export type NcdsResponse = z.infer<typeof ncdsResponseSchema>;
export type CarbResponse = z.infer<typeof carbResponseSchema>;
export type ElderlyWaitResponse = z.infer<typeof elderlyWaitResponseSchema>;
export type ElderlyScreenedSummary = z.infer<typeof elderlyScreenedSummarySchema>;
export type ElderlyScreenedResponse = z.infer<typeof elderlyScreenedResponseSchema>;
export type ElderlyJsonResponse = z.infer<typeof elderlyJsonResponseSchema>;
export type ElderlyScreenedRecord = z.infer<typeof elderlyScreenedRecordSchema>;
export type ElderlyScreenedListResponse = z.infer<typeof elderlyScreenedListResponseSchema>;
