/**
 * Isomorphic PDPA personal-data masking and log scrubbing utilities.
 *
 * Preserves 100% parity with legacy GAS `src/Utils.gs` (`maskName`, `maskPII`)
 * and `src/ClientApi.gs` (`NAME_HEADERS` exact whitelist) plus ADR-0007
 * PDPA Data Minimization (`FORBIDDEN_PII_HEADERS`).
 */

export const NAME_HEADER_LIST = Object.freeze([
  'ชื่อ-นามสกุล',
  'ชื่อ',
  'ผู้คัดกรอง',
  'อสม.รับผิดชอบ',
] as const);

/**
 * Exact column-name whitelist masked server-side when `masksReportNames()` says so (ADR-0019).
 * Intentionally excludes `คำนำหน้า` (gender title aids readability) and avoids
 * substring matching so future columns such as `ชื่อเล่น` are never altered unintentionally.
 */
export const NAME_HEADERS: ReadonlySet<string> = new Set<string>(NAME_HEADER_LIST);

/**
 * Columns that must NEVER be persisted to D1 or returned over the API
 * (ADR-0007 PDPA Data Minimization).
 */
export const FORBIDDEN_PII_HEADERS: ReadonlySet<string> = new Set<string>(['เลขบัตรประชาชน']);

/**
 * Length-based adaptive name masking per whitespace-separated word:
 * - Length 1:   unchanged
 * - Length 2-3: first char + 1 star (`*`)
 * - Length 4-6: first 2 chars + 2 stars (`**`)
 * - Length 7+:  first 3 chars + `(len - 3)` stars
 */
export function maskName(name: unknown): string {
  if (name === null || name === undefined || name === '') return '';
  const str = String(name).trim();
  if (!str) return '';

  return str
    .split(/\s+/)
    .filter((part) => part.length > 0)
    .map((part) => {
      const len = part.length;
      if (len === 1) return part;
      if (len <= 3) return `${part[0] ?? ''}*`;
      if (len <= 6) return `${part.slice(0, 2)}**`;
      return `${part.slice(0, 3)}${'*'.repeat(len - 3)}`;
    })
    .join(' ');
}

/**
 * Returns a shallow copy of `record` with all exact `NAME_HEADERS` columns
 * masked via `maskName()` when `shouldMask` is true (default).
 */
export function maskRecordNames<T extends Record<string, unknown>>(
  record: T,
  shouldMask = true,
): T {
  const out: Record<string, unknown> = { ...record };
  if (!shouldMask) return out as T;

  for (const key of Object.keys(out)) {
    if (NAME_HEADERS.has(key)) {
      out[key] = maskName(out[key]);
    }
  }
  return out as T;
}

function stringifyForRedaction(input: unknown): string {
  if (input === undefined) return '';
  if (typeof input === 'string') return input;
  if (input instanceof Error) return input.message;
  try {
    return JSON.stringify(input) ?? '';
  } catch {
    return String(input);
  }
}

/**
 * Redacts PII patterns before logging or emitting diagnostics (PDPA defense-in-depth):
 * - 13-digit Thai national IDs (plain or dashed `X-XXXX-XXXXX-XX-X`)
 * - Thai mobile numbers (`06`/`08`/`09` and `+66` variants)
 * - Sensitive JSON fields (`tel|phone|mobile`, `ชื่อ-นามสกุล|fullName|name`,
 *   `เลขบัตรประชาชน|idCard|pid`)
 */
export function maskPII(input: unknown): string {
  const text = stringifyForRedaction(input);
  if (!text) return '';

  return text
    .replace(/\b\d{13}\b/g, 'XXXXXXXXXXXXX')
    .replace(/\b\d-\d{4}-\d{5}-\d{2}-\d\b/g, 'X-XXXX-XXXXX-XX-X')
    .replace(/\b0[689]\d{8}\b/g, 'XXX')
    .replace(/\+66[689]\d{8}\b/g, '+66XXX')
    .replace(/"(tel|phone|mobile)"\s*:\s*"\d{9,10}"/gi, '"$1":"XXX"')
    .replace(/"(ชื่อ-นามสกุล|fullName|name)"\s*:\s*"(?:[^"\\]|\\.)*"/gi, '"$1":"[REDACTED]"')
    .replace(/"(เลขบัตรประชาชน|idCard|pid)"\s*:\s*"(?:[^"\\]|\\.)*"/gi, '"$1":"[REDACTED]"');
}
