// ============================================================
//  Utils.gs — shared helpers
//  - deepFreeze: recursive Object.freeze (defensive immutable)
//  - maskPII: redact PII patterns before logging (PDPA defense)
// ============================================================

/**
 * deepFreeze — recursively freeze object + nested objects/arrays.
 * Post-condition: mutating any field (deep) throws TypeError in V8 strict mode.
 *
 * Used by Config.gs to freeze CONFIG, MODULE_REGISTRY, MODULE_GROUPS at load time.
 * Hoisted cross-file (V8 June 2022 update) — safe to call from Config.gs even
 * though deepFreeze is defined here.
 *
 * Defensive:
 *   - Returns input unchanged if null/undefined/non-object
 *   - Tracks visited objects via WeakSet to avoid stack overflow on circular refs
 *   - Skips Date objects (Date methods bypass Object.freeze anyway)
 *
 * @param {*} obj - Object/array to freeze (any type accepted; non-objects returned as-is)
 * @return {*} Same obj if frozen-able; otherwise returned unchanged
 */
function deepFreeze(obj) {
  // Defensive: handle null/undefined/non-objects without throwing
  if (obj === null || typeof obj !== 'object') return obj;
  // Skip Date objects — their methods mutate internal state regardless of freeze
  if (obj instanceof Date) return obj;
  // Skip already-frozen to avoid redundant work + avoid cycles
  if (Object.isFrozen(obj)) return obj;

  // WeakSet tracks visited objects to prevent infinite recursion on circular refs
  // (initialized lazily on the outer call; not exposed to callers)
  if (!deepFreeze._visited) deepFreeze._visited = new WeakSet();
  if (deepFreeze._visited.has(obj)) return obj;
  deepFreeze._visited.add(obj);

  Object.keys(obj).forEach(function(key) {
    if (typeof obj[key] === 'object' && obj[key] !== null) {
      deepFreeze(obj[key]);
    }
  });
  const result = Object.freeze(obj);

  // Clean up WeakSet entry after this branch is done (allows reuse across calls)
  deepFreeze._visited.delete(obj);
  return result;
}

/**
 * maskPII — redact PII patterns ก่อน log (PDPA defense-in-depth).
 *
 * Patterns covered (all case-insensitive for JSON keys):
 *   1. Thai national ID 13 หลัก (plain or dashed: 1234567890123 / 1-2345-67890-12-3)
 *   2. Thai mobile: 06/08/09 prefix (plain) + +66 country code variant
 *   3. JSON fields: name/fullName/ชื่อ-นามสกุล + idCard/pid/เลขบัตรประชาชน + tel/phone/mobile
 *
 * ⚠️ Known limitations (defense only, not a substitute for not-logging-PII):
 *   - Plain-text names (not in JSON) NOT masked — by design (would over-mask common words)
 *   - Numeric strings starting with 0[689] of length 10 may false-positive (e.g. timestamps)
 *   - Thai numerals (๑๒๓) NOT matched — rare in real Apps Script data
 *
 * @param {string|Object} text — string หรือ object (จะ JSON.stringify ก่อน)
 * @return {string} text ที่ PII ถูก redact
 */
function maskPII(text) {
  if (typeof text !== 'string') text = JSON.stringify(text);
  return text
    // 1a. Thai national ID 13 หลัก (plain)
    .replace(/\b\d{13}\b/g, 'XXXXXXXXXXXXX')
    // 1b. Thai national ID with dashes (1-2345-67890-12-3) — first digit + checksum digit
    .replace(/\b\d-\d{4}-\d{5}-\d{2}-\d\b/g, 'X-XXXX-XXXXX-XX-X')
    // 2a. Thai mobile (06/08/09 prefix, 10 digits)
    .replace(/\b0[689]\d{8}\b/g, 'XXX')
    // 2b. Thai mobile with +66 country code (+668/9/6 followed by 8 digits)
    .replace(/\+66[689]\d{8}\b/g, '+66XXX')
    // 3a. JSON phone/mobile/tel fields (case-insensitive)
    .replace(/"(tel|phone|mobile)"\s*:\s*"\d{9,10}"/gi, '"$1":"XXX"')
    // 3b. JSON name/fullName/ชื่อ-นามสกุล fields (case-insensitive, handles escaped quotes)
    .replace(/"(ชื่อ-นามสกุล|fullName|name)"\s*:\s*"(?:[^"\\]|\\.)*"/gi, '"$1":"[REDACTED]"')
    // 3c. JSON ID fields (case-insensitive, handles escaped quotes)
    .replace(/"(เลขบัตรประชาชน|idCard|pid)"\s*:\s*"(?:[^"\\]|\\.)*"/gi, '"$1":"[REDACTED]"');
}

/**
 * injectUnit — pure: replace `report_hosp=<value>` substring in a 3doctor export
 * payload with `report_hosp=<unitCode>`. Used by fetchModuleWithRetry (Phase 5)
 * to loop-fetch per รพ.สต. using the same MODULE_REGISTRY payload template.
 *
 * Idempotent — calling on a payload that already has `report_hosp=OLD` overwrites
 * with the new code. If `report_hosp=` is absent or `unitCode` is falsy, the
 * payload is returned unchanged.
 *
 * Examples:
 *   injectUnit('report_pv=54-x&report_hosp=&report_tb=', '10954')
 *     → 'report_pv=54-x&report_hosp=10954&report_tb='
 *   injectUnit('report_pv=54-x&report_hosp=OLD&report_tb=', '10954')
 *     → 'report_pv=54-x&report_hosp=10954&report_tb='
 *   injectUnit('no_hosp_here', '10954') → 'no_hosp_here' (no match)
 *   injectUnit('...report_hosp=&...', '') → '...report_hosp=&...' (no code)
 *
 * @param {string} payload - 3doctor export payload (URL-encoded form data)
 * @param {string} unitCode - รพ.สต. code to inject (e.g. '10954')
 * @return {string} Payload with report_hosp=<unitCode>
 */
function injectUnit(payload, unitCode) {
  if (!payload || typeof payload !== 'string') return payload;
  if (!unitCode) return payload;
  // Match 'report_hosp=' followed by anything-up-to-next-& or end-of-string
  return payload.replace(/(report_hosp=)[^&]*/, '$1' + unitCode);
}

/**
 * THAI_NAME_TITLES — prefix titles to strip when normalizing names.
 *
 * Ordered longest-first so alternation regex matches "นางสาว" before "นาง"
 * (otherwise "นางสาว สมหญิง" → "สาว สมหญิง" — wrong).
 *
 * Coverage:
 *   - Civilian: นาย / นาง / นางสาว / ด.ช. / ด.ญ. / เด็กชาย / เด็กหญิง
 *   - Academic/medical: อาจารย์ / แพทย์ / พยาบาล / อ.
 *   - Police/military (compact form, common in 3doctor exports):
 *     พล.ต.อ. / พล.ต.ท. / พล.ต.ต. / พ.จ.ต. / พ.จ.อ. / ร.ต. / จ.ส.ต.
 *   - Acting: ว่าที่. / ว่าที่
 *
 * Note: applications of titles in Thai names can be:
 *   - "นายสมชาย" (no separator)
 *   - "นาย สมชาย" (space)
 *   - "นาย.สมชาย" (period)
 * The regex handles all three via `\\.?\\s*` after the title.
 */
const THAI_NAME_TITLES = [
  // Longest first (regex alternation order matters)
  'พล\\.ต\\.อ\\.', 'พล\\.ต\\.ท\\.', 'พล\\.ต\\.ต\\.',
  'นางสาว',
  'ว่าที่\\.?', // acting (ร้อย/ว่าที่ ร.ต.)
  'เด็กชาย', 'เด็กหญิง',
  'ด\\.ช\\.', 'ด\\.ญ\\.',
  'อาจารย์', 'แพทย์', 'พยาบาล',
  'นาย', 'นาง',
  'พ\\.จ\\.ต\\.', 'พ\\.จ\\.อ\\.',
  'พ\\.ต\\.อ\\.', 'พ\\.ต\\.ท\\.', 'พ\\.ต\\.ต\\.',
  'ร\\.ต\\.อ\\.', 'ร\\.ต\\.ท\\.', 'ร\\.ต\\.ต\\.',
  'จ\\.ส\\.ต\\.', 'จ\\.ส\\.ท\\.', 'จ\\.ส\\.อ\\.',
];

// Build title-stripping regex once (memoized via module-level const).
// Flags: 'i' (case-insensitive for English names), 'g' replaced with single ^ anchor.
const THAI_TITLE_REGEX = new RegExp('^(' + THAI_NAME_TITLES.join('|') + ')\\.?\\s*', 'i');

/**
 * maskName — pure: PDPA-compliant display masking for person names.
 *
 * Length-based adaptive algorithm — short names get proportionally more
 * masking (to prevent identification from a 2-3 char unmasked prefix),
 * long names get more visible chars (for recognition) but still masked:
 *
 *   Length 1:       unchanged (rare single-char names — masking hides nothing)
 *   Length 2-3:     keep first char + 1 star (e.g. "สม" → "ส*", "ใจดี" → "ใ*")
 *   Length 4-6:     keep first 2 chars + 2 stars (e.g. "สมชาย" → "สม**")
 *   Length 7+:      keep first 3 chars + (len - 3) stars (e.g. "นายสมชาย" → "นายสม****")
 *
 * Each space-separated word is masked independently (first name + last name
 * treated separately). Whitespace is preserved.
 *
 * Examples:
 *   maskName('สมชาย')              → 'สม**'
 *   maskName('สม')                 → 'ส*'
 *   maskName('สมชาย ใจดี')         → 'สม** ใจ**'
 *   maskName('นายสมชาย ใจดี')      → 'นายสม**** ใจ**'
 *   maskName('นาย อาจารย์ สมชาย') → 'น* อ* สม**'
 *   maskName('A')                  → 'A'
 *   maskName('')                   → ''
 *   maskName(null)                 → ''
 *
 * Use case: dashboard tables / CSV exports for non-SUPER_ADMIN users.
 * SUPER_ADMIN sees full names (operational need).
 *
 * @param {string} name - Raw full name (may include title, first, last)
 * @return {string} Masked name (preserve overall shape, hide identity)
 */
function maskName(name) {
  if (!name) return '';
  const str = String(name).trim();
  if (!str) return '';
  return str
    .split(/\s+/)
    .filter(function(p) { return p.length > 0; })
    .map(function(part) {
      const len = part.length;
      if (len === 1) return part;
      if (len <= 3)   return part[0] + '*';
      if (len <= 6)   return part.slice(0, 2) + '**';
      // 7+: keep first 3 chars, mask rest
      return part.slice(0, 3) + '*'.repeat(len - 3);
    })
    .join(' ');
}

/**
 * normalizeName — pure: normalize Thai/English person names for reliable matching.
 *
 * Pipeline:
 *   1. Trim + collapse whitespace
 *   2. Strip leading Thai title prefix (นาย/นาง/นางสาว/etc.) — fixes asymmetric
 *      formatting between sheets (e.g., NCDS "นายสมชาย" vs ELDERLY "สมชาย")
 *   3. Strip trailing periods (legacy from data export)
 *   4. Lowercase (for English/mixed names; Thai has no case)
 *
 * Examples:
 *   normalizeName('นายสมชาย ใจดี')       → 'สมชาย ใจดี'
 *   normalizeName('นางสาว สมหญิง')     → 'สมหญิง'
 *   normalizeName('นาย. สมชาย')        → 'สมชาย'
 *   normalizeName('นาง สมหญิง')        → 'สมหญิง'
 *   normalizeName('สมชาย ใจดี')         → 'สมชาย ใจดี' (no title → unchanged)
 *   normalizeName('  สมชาย  ใจดี  ')    → 'สมชาย ใจดี' (whitespace collapse)
 *   normalizeName('Somchai Jaidee.')   → 'somchai jaidee' (English lowercase)
 *   normalizeName('')                  → '' (empty preserved)
 *
 * @param {string} name - Raw name from Sheet
 * @return {string} Normalized name
 */
function normalizeName(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(THAI_TITLE_REGEX, '')
    .replace(/\.+$/, '')
    .toLowerCase();
}

/**
 * padToFiveDigits — pure: zero-pad numeric strings to 5 chars (Thai รพ.สต. code length).
 *
 * Used by fixUnitCodeFormat() to repair unit_code values that Apps Script's
 * setValues/appendRow auto-coerced from "06413" → 6413. The regex match
 * ensures non-numeric values ('UNKNOWN', 'LEGACY', Thai names) are returned
 * unchanged — only pure-digit strings shorter than 5 get padded.
 *
 * Examples:
 *   padToFiveDigits('588')    → '00588'  (was coerced from "00588")
 *   padToFiveDigits('06413')  → '06413'  (already correct — idempotent)
 *   padToFiveDigits('UNKNOWN') → 'UNKNOWN' (non-numeric preserved)
 *   padToFiveDigits('123456') → '123456' (already >= 5 digits, preserved)
 *   padToFiveDigits('')       → ''        (empty preserved)
 *   padToFiveDigits(null)     → ''        (null tolerated)
 *
 * @param {*} raw - Cell value (number | string | null)
 * @return {string} Padded code (or input unchanged if not a short numeric string)
 */
function padToFiveDigits(raw) {
  const str = String(raw == null ? '' : raw).trim();
  if (/^\d+$/.test(str) && str.length < 5) {
    return str.padStart(5, '0');
  }
  return str;
}
