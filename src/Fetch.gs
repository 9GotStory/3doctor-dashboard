// ============================================================
//  Fetch.gs — main fetch pipeline (called by triggers + sync.html)
//  - fetchAll: time-trigger entry — login once + fetch all 4 modules + auto-retry
//  - retryFetch: one-time trigger callback — retry only failed modules
//  - fetchModuleWithRetry: per-module fetch with MODULE_MAX_RETRY attempts + fallback
//  - fetchAndStore: backward-compat alias for fetchAll (referenced in setupTrigger filter)
// ============================================================

// ─────────────────────────────────────────────
//  fetchAll — Main entry point (Trigger เรียก)
//  ดึงทุก module ในครั้งเดียว (login ครั้งเดียว)
//  LockService ป้องกัน race กับ runFetch/retryFetch
// ─────────────────────────────────────────────
function fetchAll() {
  console.log({step: "fetchAll start", time: new Date().toLocaleString("th-TH")});

  const props    = PropertiesService.getScriptProperties();
  const pid      = props.getProperty(CONFIG.PROP_PID);
  const password = props.getProperty(CONFIG.PROP_PASSWORD);

  if (!pid || !password) {
    console.error({step: "fetchAll", msg: "Credentials not set — run setCredentials() first"});
    return;
  }

  // LockService — ป้องกัน concurrent writes กับ runFetch/retryFetch
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(CONFIG.LOCK_TIMEOUT_MS);
  } catch (e) {
    console.warn({step: "fetchAll", warning: "Lock not acquired, another sync running — skipping"});
    return;
  }

  try {
    // Login ครั้งเดียว ใช้กับทุก module
    const session = doLogin(pid, password);
    if (!session) { console.error({step: "fetchAll", msg: "Login failed"}); return; }
    console.log("✅ Login สำเร็จ");

    // ดึงทุก module ตามลำดับใน MODULE_GROUPS.ALL
    // Phase 5: screenerUnitMapRef — built from NCDS/CARB (name→unit_code), used for ELDERLY lookup
    //          unitNameToCodeRef — loaded from UNITS sheet (unit_name → code), converts full names to codes
    const unitNameToCodeRef = { map: {} };
    var units = readUnits();
    units.forEach(function(u) {
      if (u.name) unitNameToCodeRef.map[u.name.trim()] = u.code;
    });
    console.log("Phase 5: unitNameToCode entries: " + Object.keys(unitNameToCodeRef.map).length);

    const screenerUnitMapRef = { map: {} };
    const modules = resolveModules("ALL");
    for (let i = 0; i < modules.length; i++) {
      const m = modules[i];
      if (i > 0) Utilities.sleep(CONFIG.INTER_MODULE_DELAY_MS);
      console.log("\n── ดึงข้อมูล [" + m.key + "] ──");
      fetchModuleWithRetry(session, m, screenerUnitMapRef, unitNameToCodeRef);
    }

    // ── ถ้ามี module ล้มเหลว → ตั้ง retry trigger อัตโนมัติ ──
    const ncdsOk     = checkModuleOk(CONFIG.NCDS_META_KEY);
    const carbOk     = checkModuleOk(CONFIG.CARB_META_KEY);
    const ewaitOk    = checkModuleOk(CONFIG.ELDERLY_WAIT_KEY);
    const escreenOk  = checkModuleOk(CONFIG.ELDERLY_OK_KEY);

    if (!ncdsOk || !carbOk || !ewaitOk || !escreenOk) {
      scheduleRetry();
    } else {
      cancelRetry(); // ทุก module สำเร็จแล้ว ยกเลิก retry ถ้ามี
      console.log("🎉 fetchAll() เสร็จสิ้น — ทุก module สำเร็จ!");
      return;
    }
    console.warn("⚠️ fetchAll() เสร็จสิ้น — บาง module ล้มเหลว (retry scheduled)");
    // invalidate elderly cache เสมอหลัง fetch
    invalidateElderlyCache();
  } finally {
    lock.releaseLock();
  }
}

/**
 * retryFetch()
 * ถูกเรียกโดย retry trigger อัตโนมัติ
 * รัน fetchAll() สำหรับเฉพาะ module ที่ยังไม่สำเร็จ
 */
function retryFetch() {
  const props      = PropertiesService.getScriptProperties();
  const retryCount = parseInt(props.getProperty(CONFIG.RETRY_COUNT_KEY) || "0", 10);
  console.log({step: "retryFetch start", retryCount: retryCount, max: CONFIG.RETRY_MAX,
               time: new Date().toLocaleString("th-TH")});

  // ลบ trigger ปัจจุบัน (one-time trigger ต้องลบเองหลังใช้งาน)
  cancelRetry();

  const ncdsOk    = checkModuleOk(CONFIG.NCDS_META_KEY);
  const carbOk    = checkModuleOk(CONFIG.CARB_META_KEY);
  const ewaitOk   = checkModuleOk(CONFIG.ELDERLY_WAIT_KEY);
  const escreenOk = checkModuleOk(CONFIG.ELDERLY_OK_KEY);
  console.log({step: "retryFetch status", NCDS: ncdsOk, CARB: carbOk, EW: ewaitOk, ES: escreenOk});

  if (ncdsOk && carbOk && ewaitOk && escreenOk) {
    console.log("✅ ทุก module สำเร็จแล้ว ไม่ต้อง retry");
    props.deleteProperty(CONFIG.RETRY_COUNT_KEY);
    return;
  }

  // LockService — ป้องกัน concurrent writes กับ fetchAll/runFetch
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(CONFIG.LOCK_TIMEOUT_MS);
  } catch (e) {
    console.warn({step: "retryFetch", warning: "Lock not acquired — will retry on next trigger"});
    scheduleRetry();
    return;
  }

  try {
    // Login ครั้งเดียว
    const pid      = props.getProperty(CONFIG.PROP_PID);
    const password = props.getProperty(CONFIG.PROP_PASSWORD);
    if (!pid || !password) { console.error({step: "retryFetch", msg: "Credentials not set"}); return; }

    const session = doLogin(pid, password);
    if (!session) { console.error({step: "retryFetch", msg: "Login failed"}); scheduleRetry(); return; }
    console.log("✅ Login สำเร็จ");

    // สร้าง retry list จาก MODULE_REGISTRY — lookup เฉพาะ module ที่ยังไม่สำเร็จ
    let anyFailed = false;
    const allModules = resolveModules("ALL");
    const statusByKey = {};
    statusByKey[CONFIG.NCDS_META_KEY]      = ncdsOk;
    statusByKey[CONFIG.CARB_META_KEY]      = carbOk;
    statusByKey[CONFIG.ELDERLY_WAIT_KEY]   = ewaitOk;
    statusByKey[CONFIG.ELDERLY_OK_KEY]     = escreenOk;

    const retryList = allModules.filter(function(m) { return !statusByKey[m.key]; });

    for (let ri = 0; ri < retryList.length; ri++) {
      if (ri > 0) Utilities.sleep(CONFIG.INTER_MODULE_DELAY_MS);
      console.log("── retry " + retryList[ri].key + " ──");
      if (!fetchModuleWithRetry(session, retryList[ri], { map: {} }, { map: {} })) anyFailed = true;
    }

    if (anyFailed) {
      scheduleRetry(); // ยังไม่สำเร็จ → ตั้ง retry อีกครั้ง
    } else {
      console.log("🎉 retry สำเร็จทุก module!");
      props.deleteProperty(CONFIG.RETRY_COUNT_KEY); // reset count
    }
    // invalidate cache เสมอ — cache เดิมอาจเก่าจาก fetch ก่อนหน้า
    invalidateElderlyCache();
  } finally {
    lock.releaseLock();
  }
}

// ─────────────────────────────────────────────
//  fetchModuleWithRetry — ดึง + retry + fallback
//  cfg: schema A (ใช้ร่วมกับ MODULE_REGISTRY) {key, url, payload, referer, sheet, headerRows}
// ─────────────────────────────────────────────
function fetchModuleWithRetry(session, cfg, screenerUnitMapRef, unitNameToCodeRef) {
  const MAX_RETRY   = CONFIG.MODULE_MAX_RETRY;
  const RETRY_DELAY = CONFIG.MODULE_RETRY_DELAY_MS;

  for (let attempt = 1; attempt <= MAX_RETRY; attempt++) {
    console.log({step: "fetchModuleWithRetry", module: cfg.key, attempt: attempt, max: MAX_RETRY});
    const blob = fetchExcel(session, cfg.url, cfg.payload, cfg.referer);
    if (!blob) {
      console.error({step: "fetchModuleWithRetry", module: cfg.key, attempt: attempt, msg: "fetchExcel returned null"});
      if (attempt < MAX_RETRY) Utilities.sleep(RETRY_DELAY);
      continue;
    }
    try {
      const count = parseAndStore(blob, cfg.sheet, cfg.headerRows, getUnitSource(cfg.key), screenerUnitMapRef, unitNameToCodeRef);
      updateMetaStatus(cfg.key, new Date(),
        "✅ สำเร็จ — " + count + " แถว (attempt " + attempt + ")");
      console.log({step: "fetchModuleWithRetry", module: cfg.key, rows: count, status: "success"});
      return true;
    } catch (e) {
      console.error(e);
      console.error({step: "fetchModuleWithRetry", module: cfg.key, attempt: attempt});
    }
    if (attempt < MAX_RETRY) Utilities.sleep(RETRY_DELAY);
  }

  // Retry หมดแล้ว — ตรวจว่ายังมีข้อมูลเก่าใน Sheet ไหม
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(cfg.sheet);
  const hasOldData = sheet && sheet.getLastRow() >= 2;

  if (hasOldData) {
    console.warn({step: "fetchModuleWithRetry", module: cfg.key, warning: "Using stale data from Sheet",
                  lastUpdated: getLastUpdated(cfg.key)});
    updateMetaStatus(cfg.key, null,
      "⚠️ ดึงไม่สำเร็จ (ใช้ข้อมูลเก่า ณ " + getLastUpdated(cfg.key) + ")");
  } else {
    console.error({step: "fetchModuleWithRetry", module: cfg.key, msg: "No fallback data in Sheet"});
    updateMetaStatus(cfg.key, null, "❌ ดึงไม่สำเร็จ — ไม่มีข้อมูลสำรอง");
  }
  return false;
}

// Alias สำหรับ backward compat
// (referenced as string "fetchAndStore" in setupTrigger's filter list — kept for old triggers)
function fetchAndStore() { fetchAll(); }
