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
