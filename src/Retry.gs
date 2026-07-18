// ============================================================
//  Retry.gs — auto-retry + cache invalidation
//  - invalidateElderlyCache: clear elderlyJson cache after fetch
//  - checkModuleOk: check if module's lastStatus starts with "✅"
//  - scheduleRetry: create one-time trigger for retryFetch (10 min delay)
//  - cancelRetry: delete retry trigger if exists
// ============================================================

function invalidateElderlyCache() {
  try {
    const cache = CacheService.getScriptCache();
    cache.remove('elderlyJson');
    // ล้าง screened pages (สูงสุด 218 หน้า × filter combos — ล้างทั้งหมดไม่ได้ แต่ expire เองใน 5 นาที)
    console.log("Cache invalidated: elderlyJson");
  } catch(e) {
    console.warn({step: "invalidateElderlyCache", warning: "Failed to invalidate cache", error: e.message});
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
 * scheduleRetry()
 * ตั้ง one-time trigger ให้ retryFetch() ทำงานใน 10 นาที
 * ถ้ามี retry trigger เดิมอยู่ → ลบก่อนแล้วตั้งใหม่
 * จะไม่ตั้งถ้า retry count เกิน MAX แล้ว
 */
function scheduleRetry() {
  const props      = PropertiesService.getScriptProperties();
  const retryCount = parseInt(props.getProperty(CONFIG.RETRY_COUNT_KEY) || "0", 10);

  if (retryCount >= CONFIG.RETRY_MAX) {
    console.error({step: "scheduleRetry", msg: "Max retries reached — system failing",
                   retryCount: retryCount, max: CONFIG.RETRY_MAX});
    updateMetaStatus(CONFIG.NCDS_META_KEY, null,
      "❌ หยุดลองใหม่แล้ว (เกิน " + CONFIG.RETRY_MAX + " ครั้ง) — โปรดตรวจสอบที่หน้า Sync");
    return;
  }

  cancelRetry(); // ลบ trigger เก่าก่อน

  const trigger = ScriptApp.newTrigger("retryFetch")
    .timeBased()
    .after(CONFIG.RETRY_DELAY_MIN * 60 * 1000)
    .create();

  props.setProperty(CONFIG.RETRY_TRIGGER_KEY, trigger.getUniqueId());
  props.setProperty(CONFIG.RETRY_COUNT_KEY,   String(retryCount + 1));
  console.log({step: "scheduleRetry", retryCount: retryCount + 1, max: CONFIG.RETRY_MAX,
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
