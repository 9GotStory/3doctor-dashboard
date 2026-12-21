import { z } from 'zod';
import { normalizeBudgetYear } from '../budget-year';
import { FORBIDDEN_PII_HEADERS } from '../pdpa';

export const roleSchema = z.enum(['SUPER_ADMIN', 'ADMIN', 'UNIT_ADMIN', 'STAFF']);

export const datasetModuleKeySchema = z.enum(['NCDS', 'CARB', 'ELDERLY_WAIT', 'ELDERLY_OK']);

export const moduleGroupKeySchema = z.enum([
  'NCDS',
  'CARB',
  'ELDERLY_WAIT',
  'ELDERLY_OK',
  'ELDERLY',
  'ALL',
]);

export const syncSourceSchema = z.enum(['console', 'runner', 'import']);

/**
 * Strict 4-digit Thai Buddhist Era fiscal year string (`2565..2650`), no whitespace.
 */
export const budgetYearSchema = z.string().refine((val) => normalizeBudgetYear(val) === val, {
  message: 'budgetYear must be a 4-digit Thai fiscal year in 2565..2650',
});

/**
 * Accepts string or integer fiscal year input and normalizes it via `normalizeBudgetYear()`
 * (fail-closed on malformed, out-of-range, CE, or injection inputs).
 */
export const budgetYearInputSchema = z.union([z.string(), z.number()]).transform((val, ctx) => {
  const normalized = normalizeBudgetYear(val);
  if (!normalized) {
    ctx.addIssue({
      code: 'custom',
      message: 'budgetYear must be a 4-digit Thai fiscal year in 2565..2650',
    });
    return z.NEVER;
  }
  return normalized;
});

export const sha256HexSchema = z
  .string()
  .regex(/^[0-9a-f]{64}$/, 'Expected 64-character lowercase SHA-256 hex digest');

export const apiErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
  }),
});

export const healthResponseSchema = z.object({
  ok: z.literal(true),
  env: z.string().min(1),
  database: z.literal('connected'),
  colo: z.string().optional(),
});

const PROTOTYPE_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function hasForbiddenPiiKey(record: Record<string, unknown>): boolean {
  return Object.keys(record).some((key) => FORBIDDEN_PII_HEADERS.has(key.trim()));
}

/**
 * Removes any forbidden PDPA keys (e.g. `เลขบัตรประชาชน`) and prototype-polluting
 * keys (`__proto__`, `constructor`, `prototype`) from a record object.
 */
export function stripForbiddenPiiFields<T extends Record<string, unknown>>(
  record: T,
): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (PROTOTYPE_POLLUTION_KEYS.has(key)) continue;
    if (!FORBIDDEN_PII_HEADERS.has(key.trim())) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

export const recordCellValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

/**
 * Generic 3doctor dataset record schema enforcing ADR-0007 PDPA Data Minimization:
 * explicitly rejects any record containing `เลขบัตรประชาชน`.
 */
export const genericRecordSchema = z
  .record(z.string(), recordCellValueSchema)
  .refine((rec) => !hasForbiddenPiiKey(rec), {
    message: 'Record must not contain forbidden PDPA field เลขบัตรประชาชน',
  });

export type ApiErrorEnvelope = z.infer<typeof apiErrorEnvelopeSchema>;
export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type GenericRecord = z.infer<typeof genericRecordSchema>;
export type SyncSource = z.infer<typeof syncSourceSchema>;
