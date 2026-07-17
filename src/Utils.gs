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
 * @param {Object} obj
 * @return {Object} same obj, deeply frozen
 */
function deepFreeze(obj) {
  Object.keys(obj).forEach(function(key) {
    if (typeof obj[key] === 'object' && obj[key] !== null) {
      deepFreeze(obj[key]);
    }
  });
  return Object.freeze(obj);
}

/**
 * maskPII — redact PII patterns ก่อน log (PDPA defense-in-depth).
 * ครอบคลุม: เลขบัตร 13 หลัก, เบอร์โทร (Thai mobile pattern), ชื่อ-นามสกุล + ID fields ใน JSON
 *
 * ⚠️ Known limitations (defense only, not a substitute for not-logging-PII):
 *   - Pattern 3 (`\b0[689]\d{8}\b`) restricted to Thai mobile (06/08/09 prefix) to reduce false positives
 *   - Plain-text names (not in JSON) NOT masked — by design (would over-mask common words)
 *   - 13-digit pattern matches any 13-digit number (acceptable for PDPA-safe side)
 *
 * @param {string|Object} text — string หรือ object (จะ JSON.stringify ก่อน)
 * @return {string} text ที่ PII ถูก redact
 */
function maskPII(text) {
  if (typeof text !== 'string') text = JSON.stringify(text);
  return text
    .replace(/\b\d{13}\b/g, 'XXXXXXXXXXXXX')                                          // Thai national ID 13 หลัก
    .replace(/"(tel|phone|mobile)"\s*:\s*"\d{9,10}"/gi, '"$1":"XXX"')                 // phone field (JSON)
    .replace(/\b0[689]\d{8}\b/g, 'XXX')                                               // Thai mobile (06/08/09 prefix)
    .replace(/"(ชื่อ-นามสกุล|fullName|name)"\s*:\s*"[^"]+"/g, '"$1":"[REDACTED]"')    // name field (JSON)
    .replace(/"(เลขบัตรประชาชน|idCard|pid)"\s*:\s*"[^"]+"/g, '"$1":"[REDACTED]"');    // ID field (JSON)
}

