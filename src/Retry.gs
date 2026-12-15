// ============================================================
//  Retry.gs — auto-retry + cache invalidation
//  - invalidateElderlyCache: bump CACHE_VER → orphans all scope-hashed keys
//  - getCacheVer / bumpCacheVer: ScriptProperty-backed version counter
//  - checkModuleOk: check if module's lastStatus starts with "✅"
//  - scheduleRetry: create one-time trigger for retryFetch (10 min delay)
//  - cancelRetry: delete retry trigger if exists
//
//  Phase 3 §3.5 — cache invalidation strategy: CacheService has no wildcard
//  removal, so we version all cache keys with `_v<N>`. Bumping N orphans all
//  old keys, which auto-expire via TTL (5-10 min).
// ============================================================

/**
 * CACHE_VER_KEY — ScriptProperty key storing the current cache version.
 * Increment to invalidate all versioned cache entries.
 */
const CACHE_VER_KEY = 'CACHE_VER';

/**
 * getCacheVer — read current cache version (default '1').
 * Used as prefix in cache keys (e.g., 'elderlyJson_v1_<scopeHash>').
 *
 * @return {string} Current version string
 */
function getCacheVer() {
  try {
    return PropertiesService.getScriptProperties().getProperty(CACHE_VER_KEY) || '1';
  } catch (e) {
    return '1';
  }
}

/**
 * bumpCacheVer — increment cache version → orphans all old versioned keys.
 * Old keys auto-expire via their TTL (5-10 min). New fetches populate new keys.
 *
 * @return {string} New version string
 */
function bumpCacheVer() {
  const props = PropertiesService.getScriptProperties();
  const cur   = parseInt(getCacheVer(), 10) || 1;
  const next  = String(cur + 1);
  props.setProperty(CACHE_VER_KEY, next);
  return next;
}

/**
 * invalidateElderlyCache — bump cache version to orphan all scope-hashed keys.
 *
 * Phase 3 §3.5: Previous behavior was `cache.remove('elderlyJson')` which only
 * worked when cache keys were static. With scope-hashed keys (one per user
 * scope), removal-by-name is impossible — CacheService has no wildcard support.
 * Versioning is the documented best practice.
 */
function invalidateElderlyCache() {
  try {
    const newVer = bumpCacheVer();
    console.log({step: "invalidateElderlyCache", newVer: newVer,
                 msg: "Cache version bumped — old keys orphaned, will expire via TTL"});
  } catch(e) {
    console.warn({step: "invalidateElderlyCache", warning: "Failed to bump cache ver", error: e.message});
  }
}

// ─────────────────────────────────────────────
//  Auto-Retry Logic
// ─────────────────────────────────────────────

/** checkModuleOk — ตรวจว่า module นี้ status สำเร็จ */
function checkModuleOk(metaKey) {
  const status = getMetaValue(metaKey + "_lastStatus");
  return status.startsWith("✅");
}

/**
 * scheduleRetry(budgetYear)
 * ตั้ง one-time trigger ให้ retryFetch() ทำงานใน 10 นาที
 * ถ้ามี retry trigger เดิมอยู่ → ลบก่อนแล้วตั้งใหม่
 * จะไม่ตั้งถ้า retry count เกิน MAX แล้ว
 *
 * @param {string|number} [budgetYear] - Target fiscal year to retry
 */
function scheduleRetry(budgetYear) {
  const props      = PropertiesService.getScriptProperties();
  const retryCount = parseInt(props.getProperty(CONFIG.RETRY_COUNT_KEY) || "0", 10) || 0;
  const targetYear = normalizeBudgetYear(budgetYear)
    || normalizeBudgetYear(props.getProperty(CONFIG.RETRY_BUDGET_YEAR_KEY))
    || getCurrentBudgetYear();

  if (retryCount >= CONFIG.RETRY_MAX) {
    console.error({step: "scheduleRetry", budgetYear: targetYear, msg: "Max retries reached — system failing",
                   retryCount: retryCount, max: CONFIG.RETRY_MAX});
    updateMetaStatus(getMetaKeyForYear(CONFIG.NCDS_META_KEY, targetYear), null,
      "❌ หยุดลองใหม่แล้ว (เกิน " + CONFIG.RETRY_MAX + " ครั้ง) — โปรดตรวจสอบที่หน้า Sync");
    return;
  }

  cancelRetry(); // ลบ trigger เก่าก่อน

  const trigger = ScriptApp.newTrigger("retryFetch")
    .timeBased()
    .after(CONFIG.RETRY_DELAY_MIN * 60 * 1000)
    .create();

  props.setProperty(CONFIG.RETRY_TRIGGER_KEY,     trigger.getUniqueId());
  props.setProperty(CONFIG.RETRY_COUNT_KEY,       String(retryCount + 1));
  props.setProperty(CONFIG.RETRY_BUDGET_YEAR_KEY, targetYear);
  console.log({step: "scheduleRetry", budgetYear: targetYear, retryCount: retryCount + 1, max: CONFIG.RETRY_MAX,
               delayMin: CONFIG.RETRY_DELAY_MIN, triggerId: trigger.getUniqueId()});
}

/** cancelRetry — ลบ retry trigger ถ้ามี */
function cancelRetry() {
  const props     = PropertiesService.getScriptProperties();
  const triggerId = props.getProperty(CONFIG.RETRY_TRIGGER_KEY);
  if (!triggerId) return;

  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getUniqueId() === triggerId) {
      ScriptApp.deleteTrigger(t);
      console.log({step: "cancelRetry", deleted: triggerId});
    }
  });
  props.deleteProperty(CONFIG.RETRY_TRIGGER_KEY);
}
