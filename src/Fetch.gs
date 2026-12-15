// ============================================================
//  Fetch.gs — main fetch pipeline (called by triggers + runFetch)
//  - fetchAll(budgetYear): time-trigger entry — auto-detects current Thai fiscal year,
//    resets RETRY_COUNT on fresh scheduled runs, stores RETRY_BUDGET_YEAR, always invalidates cache
//  - retryFetch(): one-time trigger callback — retries only failed modules of RETRY_BUDGET_YEAR
//  - fetchModuleWithRetry: per-module fetch with MODULE_MAX_RETRY attempts + fallback
//  - fetchAndStore: backward-compat alias for fetchAll (referenced in setupTrigger filter)
// ============================================================

// ─────────────────────────────────────────────
//  fetchAll — Main entry point (Trigger เรียก)
//  ดึงทุก module ในครั้งเดียว (login ครั้งเดียว)
//  LockService ป้องกัน race กับ runFetch/retryFetch
// ─────────────────────────────────────────────
function fetchAll(budgetYear) {
  // GAS time-driven triggers pass an event object as the first argument — treat as omitted.
  let targetYear;
  if (budgetYear === undefined || budgetYear === null || budgetYear === '' || typeof budgetYear === 'object') {
    targetYear = getCurrentBudgetYear();
  } else {
    targetYear = normalizeBudgetYear(budgetYear);
    if (!targetYear) {
      console.error({step: "fetchAll", msg: "Invalid budgetYear", budgetYear: maskPII(String(budgetYear)).substring(0, 50)});
      return;
    }
  }

  console.log({step: "fetchAll start", budgetYear: targetYear, time: new Date().toLocaleString("th-TH")});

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
    // Fresh scheduled run: reset prior RETRY_COUNT lockout & persist target RETRY_BUDGET_YEAR
    props.deleteProperty(CONFIG.RETRY_COUNT_KEY);
    props.setProperty(CONFIG.RETRY_BUDGET_YEAR_KEY, targetYear);

    // Login ครั้งเดียว ใช้กับทุก module
    const session = doLogin(pid, password);
    if (!session) {
      console.error({step: "fetchAll", budgetYear: targetYear, msg: "Login failed"});
      scheduleRetry(targetYear);
      return;
    }
    console.log("✅ Login สำเร็จ (ปีงบ " + targetYear + ")");

    // ดึงทุก module ตามลำดับใน MODULE_GROUPS.ALL สำหรับ targetYear
    const modules = resolveModules("ALL", targetYear);
    for (let i = 0; i < modules.length; i++) {
      const m = modules[i];
      if (i > 0) Utilities.sleep(CONFIG.INTER_MODULE_DELAY_MS);
      console.log("\n── ดึงข้อมูล [" + m.metaKey + " → " + m.sheet + "] ──");
      fetchModuleWithRetry(session, m);
    }

    // ── ถ้ามี module ล้มเหลว → ตั้ง retry trigger อัตโนมัติสำหรับปีนี้ ──
    const failedModules = modules.filter(function(m) {
      return !checkModuleOk(m.metaKey);
    });

    if (failedModules.length > 0) {
      scheduleRetry(targetYear);
      console.warn("⚠️ fetchAll(" + targetYear + ") เสร็จสิ้น — บาง module ล้มเหลว (retry scheduled)");
    } else {
      cancelRetry(); // ทุก module สำเร็จแล้ว ยกเลิก retry ถ้ามี
      props.deleteProperty(CONFIG.RETRY_COUNT_KEY);
      props.deleteProperty(CONFIG.RETRY_BUDGET_YEAR_KEY);
      console.log("🎉 fetchAll(" + targetYear + ") เสร็จสิ้น — ทุก module สำเร็จ!");
    }

    // invalidate elderly/dashboard cache เสมอหลัง fetch (รวมถึงกรณีทุก module สำเร็จ)
    invalidateElderlyCache();
  } finally {
    lock.releaseLock();
  }
}

/**
 * retryFetch()
 * ถูกเรียกโดย retry trigger อัตโนมัติ
 * รัน fetch เฉพาะ module ที่ยังไม่สำเร็จของปี RETRY_BUDGET_YEAR
 */
function retryFetch() {
  const props      = PropertiesService.getScriptProperties();
  const retryCount = parseInt(props.getProperty(CONFIG.RETRY_COUNT_KEY) || "0", 10) || 0;
  const targetYear = normalizeBudgetYear(props.getProperty(CONFIG.RETRY_BUDGET_YEAR_KEY)) || getCurrentBudgetYear();
  console.log({step: "retryFetch start", budgetYear: targetYear, retryCount: retryCount, max: CONFIG.RETRY_MAX,
               time: new Date().toLocaleString("th-TH")});

  // ลบ trigger ปัจจุบัน (one-time trigger ต้องลบเองหลังใช้งาน)
  cancelRetry();

  const allModules = resolveModules("ALL", targetYear);
  const statusSummary = {};
  const retryList = [];
  allModules.forEach(function(m) {
    const ok = checkModuleOk(m.metaKey);
    statusSummary[m.key] = ok;
    if (!ok) retryList.push(m);
  });
  console.log({step: "retryFetch status", budgetYear: targetYear, status: statusSummary});

  if (retryList.length === 0) {
    console.log("✅ ทุก module สำเร็จแล้ว ไม่ต้อง retry");
    props.deleteProperty(CONFIG.RETRY_COUNT_KEY);
    props.deleteProperty(CONFIG.RETRY_BUDGET_YEAR_KEY);
    return;
  }

  // LockService — ป้องกัน concurrent writes กับ fetchAll/runFetch
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(CONFIG.LOCK_TIMEOUT_MS);
  } catch (e) {
    console.warn({step: "retryFetch", warning: "Lock not acquired — will retry on next trigger"});
    scheduleRetry(targetYear);
    return;
  }

  try {
    // Login ครั้งเดียว
    const pid      = props.getProperty(CONFIG.PROP_PID);
    const password = props.getProperty(CONFIG.PROP_PASSWORD);
    if (!pid || !password) { console.error({step: "retryFetch", msg: "Credentials not set"}); return; }

    const session = doLogin(pid, password);
    if (!session) {
      console.error({step: "retryFetch", budgetYear: targetYear, msg: "Login failed"});
      scheduleRetry(targetYear);
      return;
    }
    console.log("✅ Login สำเร็จ (retry ปีงบ " + targetYear + ")");

    let anyFailed = false;
    for (let ri = 0; ri < retryList.length; ri++) {
      if (ri > 0) Utilities.sleep(CONFIG.INTER_MODULE_DELAY_MS);
      console.log("── retry " + retryList[ri].metaKey + " ──");
      if (!fetchModuleWithRetry(session, retryList[ri])) anyFailed = true;
    }

    if (anyFailed) {
      scheduleRetry(targetYear); // ยังไม่สำเร็จ → ตั้ง retry อีกครั้ง
    } else {
      console.log("🎉 retry (" + targetYear + ") สำเร็จทุก module!");
      props.deleteProperty(CONFIG.RETRY_COUNT_KEY);
      props.deleteProperty(CONFIG.RETRY_BUDGET_YEAR_KEY);
    }
    // invalidate cache เสมอ — cache เดิมอาจเก่าจาก fetch ก่อนหน้า
    invalidateElderlyCache();
  } finally {
    lock.releaseLock();
  }
}

// ─────────────────────────────────────────────
//  fetchModuleWithRetry — ดึง + retry + fallback
//  cfg: resolved module config {key, metaKey, url, payload, referer, sheet, headerRows, budgetYear}
// ─────────────────────────────────────────────
function fetchModuleWithRetry(session, cfg) {
  const MAX_RETRY   = CONFIG.MODULE_MAX_RETRY;
  const RETRY_DELAY = CONFIG.MODULE_RETRY_DELAY_MS;
  const metaKey     = cfg.metaKey || cfg.key;

  for (let attempt = 1; attempt <= MAX_RETRY; attempt++) {
    console.log({step: "fetchModuleWithRetry", module: metaKey, sheet: cfg.sheet, attempt: attempt, max: MAX_RETRY});
    const blob = fetchExcel(session, cfg.url, cfg.payload, cfg.referer);
    if (!blob) {
      console.error({step: "fetchModuleWithRetry", module: metaKey, attempt: attempt, msg: "fetchExcel returned null"});
      if (attempt < MAX_RETRY) Utilities.sleep(RETRY_DELAY);
      continue;
    }
    try {
      const count = parseAndStore(blob, cfg.sheet, cfg.headerRows);
      updateMetaStatus(metaKey, new Date(),
        "✅ สำเร็จ — " + count + " แถว (attempt " + attempt + ")");
      console.log({step: "fetchModuleWithRetry", module: metaKey, rows: count, status: "success"});
      return true;
    } catch (e) {
      console.error(e);
      console.error({step: "fetchModuleWithRetry", module: metaKey, attempt: attempt});
    }
    if (attempt < MAX_RETRY) Utilities.sleep(RETRY_DELAY);
  }

  // Retry หมดแล้ว — ตรวจว่ายังมีข้อมูลเก่าใน Sheet ไหม
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(cfg.sheet);
  const hasOldData = sheet && sheet.getLastRow() >= 2;

  if (hasOldData) {
    console.warn({step: "fetchModuleWithRetry", module: metaKey, warning: "Using stale data from Sheet",
                  lastUpdated: getLastUpdated(metaKey)});
    updateMetaStatus(metaKey, null,
      "⚠️ ดึงไม่สำเร็จ (ใช้ข้อมูลเก่า ณ " + getLastUpdated(metaKey) + ")");
  } else {
    console.error({step: "fetchModuleWithRetry", module: metaKey, msg: "No fallback data in Sheet"});
    updateMetaStatus(metaKey, null, "❌ ดึงไม่สำเร็จ — ไม่มีข้อมูลสำรอง");
  }
  return false;
}

// Alias สำหรับ backward compat
// (referenced as string "fetchAndStore" in setupTrigger's filter list — kept for old triggers)
function fetchAndStore(budgetYear) { fetchAll(budgetYear); }
