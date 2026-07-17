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
