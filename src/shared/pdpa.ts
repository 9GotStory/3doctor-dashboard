/**
 * Isomorphic PDPA personal-data masking and log scrubbing utilities.
 *
 * Preserves 100% parity with legacy GAS `src/Utils.gs` (`maskName`, `maskPII`)
 * and `src/ClientApi.gs` (`NAME_HEADERS` exact whitelist) plus the ADR-0027 rule that a full
 * national ID never reaches a dataset table (`cutNationalIds`).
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
 * Cuts every full national ID in a cell to the form that the source masks: the first 8 digits and
 * 5 X (ADR-0027, decision 5). Any other text is returned as it is. A full number is 13 digits in a
 * row, or 13 digits with a space or a dash between the groups of the card (1-4-5-2-1). Other
 * grouping is left alone, because ranges of dates and telephone numbers look like it.
 */
export function cutNationalIds(text: string): string {
  return text
    .replace(/(^|\D)(\d)[\s-](\d{4})[\s-](\d{3})\d{2}[\s-]\d{2}[\s-]\d(?!\d)/g, '$1$2$3$4XXXXX')
    .replace(/(\d{8})\d{5,}/g, '$1XXXXX');
}

/** Whether a key or a value of a row, at any depth, holds a full national ID. */
export function holdsNationalId(value: unknown): boolean {
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).some(
      ([key, item]) => holdsNationalId(key) || holdsNationalId(item),
    );
  }
  const text = String(value);
  return cutNationalIds(text) !== text;
}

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
 * - 13-digit Thai national IDs (plain or dashed `X-XXXX-XXXXX-XX-X`), in full or as the source
 *   masks them: the first 8 digits and 5 X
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
    .replace(/\d{8}X{5}/gi, 'XXXXXXXXXXXXX')
    .replace(/\d[\s-]\d{4}[\s-]\d{3}XX[\s-]XX[\s-]X/gi, 'X-XXXX-XXXXX-XX-X')
    .replace(/\b0[689]\d{8}\b/g, 'XXX')
    .replace(/\+66[689]\d{8}\b/g, '+66XXX')
    .replace(/"(tel|phone|mobile)"\s*:\s*"\d{9,10}"/gi, '"$1":"XXX"')
    .replace(/"(ชื่อ-นามสกุล|fullName|name)"\s*:\s*"(?:[^"\\]|\\.)*"/gi, '"$1":"[REDACTED]"')
    .replace(/"(เลขบัตรประชาชน|idCard|pid)"\s*:\s*"(?:[^"\\]|\\.)*"/gi, '"$1":"[REDACTED]"');
}
