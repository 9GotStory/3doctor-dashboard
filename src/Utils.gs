// ============================================================
//  Utils.gs — shared helpers (v5.5 — tambon-based scoping)
//  - deepFreeze: recursive Object.freeze (defensive immutable)
//  - maskPII: redact PII patterns before logging (PDPA defense)
//  - maskName: PDPA name masking for non-SUPER_ADMIN display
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
  if (obj === null || typeof obj !== 'object') return obj;
  if (obj instanceof Date) return obj;
  if (Object.isFrozen(obj)) return obj;

  if (!deepFreeze._visited) deepFreeze._visited = new WeakSet();
  if (deepFreeze._visited.has(obj)) return obj;
  deepFreeze._visited.add(obj);

  Object.keys(obj).forEach(function(key) {
    if (typeof obj[key] === 'object' && obj[key] !== null) {
      deepFreeze(obj[key]);
    }
  });
  const result = Object.freeze(obj);
  deepFreeze._visited.delete(obj);
  return result;
}

/**
 * maskPII — redact PII patterns ก่อน log (PDPA defense-in-depth).
 *
 * Patterns covered (all case-insensitive for JSON keys):
 *   1. Thai national ID 13 หลัก (plain or dashed)
 *   2. Thai mobile: 06/08/09 prefix + +66 variant
 *   3. JSON fields: name/fullName/ชื่อ-นามสกุล + idCard/pid + tel/phone/mobile
 *
 * @param {string|Object} text — string หรือ object (จะ JSON.stringify ก่อน)
 * @return {string} text ที่ PII ถูก redact
 */
function maskPII(text) {
  if (typeof text !== 'string') text = JSON.stringify(text);
  return text
    .replace(/\b\d{13}\b/g, 'XXXXXXXXXXXXX')
    .replace(/\b\d-\d{4}-\d{5}-\d{2}-\d\b/g, 'X-XXXX-XXXXX-XX-X')
    .replace(/\b0[689]\d{8}\b/g, 'XXX')
    .replace(/\+66[689]\d{8}\b/g, '+66XXX')
    .replace(/"(tel|phone|mobile)"\s*:\s*"\d{9,10}"/gi, '"$1":"XXX"')
    .replace(/"(ชื่อ-นามสกุล|fullName|name)"\s*:\s*"(?:[^"\\]|\\.)*"/gi, '"$1":"[REDACTED]"')
    .replace(/"(เลขบัตรประชาชน|idCard|pid)"\s*:\s*"(?:[^"\\]|\\.)*"/gi, '"$1":"[REDACTED]"');
}

/**
 * maskName — pure: PDPA-compliant display masking for person names.
 *
 * Length-based adaptive algorithm — short names get proportionally more
 * masking, long names get more visible chars (for recognition):
 *
 *   Length 1:       unchanged
 *   Length 2-3:     keep first char + 1 star
 *   Length 4-6:     keep first 2 chars + 2 stars
 *   Length 7+:      keep first 3 chars + (len - 3) stars
 *
 * Each space-separated word masked independently. Whitespace preserved.
 *
 * @param {string} name - Raw full name
 * @return {string} Masked name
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
      return part.slice(0, 3) + '*'.repeat(len - 3);
    })
    .join(' ');
}

/**
 * safeCachePut — wrapper around cache.put to catch and log 100KB limit errors.
 *
 * @param {GoogleAppsScript.Cache.Cache} cache - The cache instance
 * @param {string} key - Cache key
 * @param {string} val - Stringified JSON payload
 * @param {number} ttl - Time to live in seconds
 */
function safeCachePut(cache, key, val, ttl) {
  try {
    cache.put(key, val, ttl);
  } catch (ce) {
    console.warn({
      step: 'safeCachePut',
      key: key,
      valLength: val ? val.length : 0,
      error: ce.message,
      note: 'If valLength > 100000, this is the GAS CacheService 100KB limit'
    });
  }
}
