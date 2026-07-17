// code.gs — legacy file (Phase 2 in progress)
// Header + CONFIG + MODULE_REGISTRY + resolveModules → src/Config.gs (step 2.1)
// doGet → src/Entry.gs (step 2.2)
// Client API (getNcdsJson/getCarbJson/getElderlyJson/getElderlyScreened/buildResponse
//   + formatBirthYear + maskName) → src/ClientApi.gs (step 2.7)
// Remaining content will be distributed across src/*.gs in steps 2.8–2.11
// This file will be deleted in step 2.13.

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
    // (lookup จาก MODULE_REGISTRY → ไม่ต้อง duplicate config)
    const modules = resolveModules("ALL");
    for (let i = 0; i < modules.length; i++) {
      const m = modules[i];
      if (i > 0) Utilities.sleep(CONFIG.INTER_MODULE_DELAY_MS);
      console.log("\n── ดึงข้อมูล [" + m.key + "] ──");
      fetchModuleWithRetry(session, m);
    }

    // ── ถ้ามี module ล้มเหลว → ตั้ง retry trigger อัตโนมัติ ──
    var ncdsOk     = checkModuleOk(CONFIG.NCDS_META_KEY);
    var carbOk     = checkModuleOk(CONFIG.CARB_META_KEY);
    var ewaitOk    = checkModuleOk(CONFIG.ELDERLY_WAIT_KEY);
    var escreenOk  = checkModuleOk(CONFIG.ELDERLY_OK_KEY);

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

// (invalidateElderlyCache + checkModuleOk + scheduleRetry + cancelRetry
//  moved to src/Retry.gs in Phase 2 step 2.6)

/**
 * retryFetch()
 * ถูกเรียกโดย retry trigger อัตโนมัติ
 * รัน fetchAll() สำหรับเฉพาะ module ที่ยังไม่สำเร็จ
 */
function retryFetch() {
  var props      = PropertiesService.getScriptProperties();
  var retryCount = parseInt(props.getProperty(CONFIG.RETRY_COUNT_KEY) || "0", 10);
  console.log({step: "retryFetch start", retryCount: retryCount, max: CONFIG.RETRY_MAX,
               time: new Date().toLocaleString("th-TH")});

  // ลบ trigger ปัจจุบัน (one-time trigger ต้องลบเองหลังใช้งาน)
  cancelRetry();

  var ncdsOk    = checkModuleOk(CONFIG.NCDS_META_KEY);
  var carbOk    = checkModuleOk(CONFIG.CARB_META_KEY);
  var ewaitOk   = checkModuleOk(CONFIG.ELDERLY_WAIT_KEY);
  var escreenOk = checkModuleOk(CONFIG.ELDERLY_OK_KEY);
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
    var pid      = props.getProperty(CONFIG.PROP_PID);
    var password = props.getProperty(CONFIG.PROP_PASSWORD);
    if (!pid || !password) { console.error({step: "retryFetch", msg: "Credentials not set"}); return; }

    var session = doLogin(pid, password);
    if (!session) { console.error({step: "retryFetch", msg: "Login failed"}); scheduleRetry(); return; }
    console.log("✅ Login สำเร็จ");

    // สร้าง retry list จาก MODULE_REGISTRY — lookup เฉพาะ module ที่ยังไม่สำเร็จ
    var anyFailed = false;
    const allModules = resolveModules("ALL");
    const statusByKey = {};
    statusByKey[CONFIG.NCDS_META_KEY]      = ncdsOk;
    statusByKey[CONFIG.CARB_META_KEY]      = carbOk;
    statusByKey[CONFIG.ELDERLY_WAIT_KEY]   = ewaitOk;
    statusByKey[CONFIG.ELDERLY_OK_KEY]     = escreenOk;

    var retryList = allModules.filter(function(m) { return !statusByKey[m.key]; });

    for (var ri = 0; ri < retryList.length; ri++) {
      if (ri > 0) Utilities.sleep(CONFIG.INTER_MODULE_DELAY_MS);
      console.log("── retry " + retryList[ri].key + " ──");
      if (!fetchModuleWithRetry(session, retryList[ri])) anyFailed = true;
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
function fetchModuleWithRetry(session, cfg) {
  const MAX_RETRY   = CONFIG.MODULE_MAX_RETRY;
  const RETRY_DELAY = CONFIG.MODULE_RETRY_DELAY_MS;

  for (var attempt = 1; attempt <= MAX_RETRY; attempt++) {
    console.log({step: "fetchModuleWithRetry", module: cfg.key, attempt: attempt, max: MAX_RETRY});
    var blob = fetchExcel(session, cfg.url, cfg.payload, cfg.referer);
    if (!blob) {
      console.error({step: "fetchModuleWithRetry", module: cfg.key, attempt: attempt, msg: "fetchExcel returned null"});
      if (attempt < MAX_RETRY) Utilities.sleep(RETRY_DELAY);
      continue;
    }
    try {
      var count = parseAndStore(blob, cfg.sheet, cfg.headerRows);
      updateMetaStatus(cfg.key, new Date(),
        "✅ สำเร็จ — " + count + " แถว (attempt " + attempt + ")");
      console.log({step: "fetchModuleWithRetry", module: cfg.key, rows: count, status: "success"});
      return true;
    } catch (e) {
      console.error({step: "fetchModuleWithRetry", module: cfg.key, attempt: attempt, errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
    }
    if (attempt < MAX_RETRY) Utilities.sleep(RETRY_DELAY);
  }

  // Retry หมดแล้ว — ตรวจว่ายังมีข้อมูลเก่าใน Sheet ไหม
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(cfg.sheet);
  var hasOldData = sheet && sheet.getLastRow() >= 2;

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
function fetchAndStore() { fetchAll(); }

// (doLogin + extractCookies + buildCookieHeader moved to src/Auth.gs in Phase 2 step 2.3)
// (fetchExcel + parseAndStore moved to src/Excel.gs in Phase 2 step 2.5)

// ─────────────────────────────────────────────
//  Sync Page API  — เรียกจาก sync.html
// ─────────────────────────────────────────────
const SYNC_PIN = "9999";

/**
 * getSyncStatus(pin) — ดูสถานะปัจจุบันของทั้ง 2 module
 */
function getSyncStatus(pin) {
  if (pin !== SYNC_PIN) return { error: "PIN ไม่ถูกต้อง" };
  var result = {};
  [CONFIG.NCDS_META_KEY, CONFIG.CARB_META_KEY,
   CONFIG.ELDERLY_WAIT_KEY, CONFIG.ELDERLY_OK_KEY].forEach(function(key) {
    result[key] = {
      updatedAt:  getMetaValue(key + "_updatedAt"),
      lastStatus: getMetaValue(key + "_lastStatus"),
      lastRun:    getMetaValue(key + "_lastRun"),
    };
  });
  return result;
}

// (getMetaValue + getLastUpdated + writeToSheet + updateMetaStatus + getOrCreateFolder
//  moved to src/Sheet.gs in Phase 2 step 2.4)

// (Module Registry + MODULE_GROUPS + validateModuleRegistry + IIFE validateOnLoad
//  + resolveModules moved to src/Config.gs in Phase 2 step 2.1)

/**
 * runFetch(pin, moduleKey) — รัน fetch พร้อมเก็บ logs แล้วคืนค่า
 *
 * ใช้ LockService เพื่อป้องกัน race condition กับ fetchAll/retryFetch ที่อาจทำงานพร้อมกัน
 * Top-level try/catch เพื่อ ensure return type consistent (ไม่ throw ออกไป sync.html)
 *
 * @param {string} pin — PIN สำหรับเข้าใช้ sync
 * @param {string} moduleKey — NCDS | CARB | ELDERLY_WAIT | ELDERLY_OK | ELDERLY | ALL
 * @return {{success: boolean, logs: Array.<{time: string, msg: string}>}}
 */
function runFetch(pin, moduleKey) {
  if (pin !== SYNC_PIN) {
    return { success: false, logs: [logEntry("❌ PIN ไม่ถูกต้อง")] };
  }

  const logs = [];
  function log(msg) {
    logs.push(logEntry(msg));
    console.log(msg);
  }

  // Top-level try/catch — ทุก error ต้อง return {success, logs} ไม่ใช่ throw
  // เพื่อให้ sync.html ได้ successHandler เสมอ (ไม่ failureHandler)
  try {
    // Resolve modules จาก registry — จะ throw ถ้ามี config mismatch
    let modules;
    try {
      modules = resolveModules(moduleKey);
    } catch (e) {
      log("❌ " + e.message);
      return { success: false, logs: logs };
    }
    if (!modules) {
      log("❌ moduleKey ไม่ถูกต้อง: " + moduleKey);
      return { success: false, logs: logs };
    }

    const props    = PropertiesService.getScriptProperties();
    const pid      = props.getProperty(CONFIG.PROP_PID);
    const password = props.getProperty(CONFIG.PROP_PASSWORD);

    if (!pid || !password) {
      log("❌ ไม่พบ credential — กรุณารัน setCredentials() ก่อน");
      return { success: false, logs: logs };
    }

    log("════════════════════════════════");
    log("▶ เริ่ม runFetch [" + moduleKey + "] — " + modules.length + " modules "
        + Utilities.formatDate(new Date(), "Asia/Bangkok", "dd/MM/yyyy HH:mm:ss"));
    log("════════════════════════════════");
    log("   modules: " + modules.map(function(m){ return m.key; }).join(", "));

    // LockService — ป้องกัน concurrent writes กับ fetchAll/retryFetch
    const lock = LockService.getScriptLock();
    try {
      lock.waitLock(CONFIG.LOCK_TIMEOUT_MS);
    } catch (e) {
      log("⚠️ ไม่ได้รับ lock ภายใน " + (CONFIG.LOCK_TIMEOUT_MS / 1000) + "s — อาจมี sync อื่นกำลังทำงาน");
      return { success: false, logs: logs };
    }

    try {
      // Login ครั้งเดียว
      log("→ กำลัง Login...");
      const session = doLogin(pid, password);
      if (!session) {
        log("❌ Login ล้มเหลว");
        return { success: false, logs: logs };
      }
      log("✅ Login สำเร็จ");

      let allSuccess = true;
      for (let mi = 0; mi < modules.length; mi++) {
        const moduleCfg = modules[mi];
        if (mi > 0) {
          log("── รอ " + (CONFIG.INTER_MODULE_DELAY_MS / 1000) + " วินาทีก่อนดึง module ถัดไป...");
          Utilities.sleep(CONFIG.INTER_MODULE_DELAY_MS);
        }
        log("\n── [" + moduleCfg.key + "] เริ่มดึงข้อมูล ──");
        const ok = runFetchModule(session, moduleCfg, log);
        if (!ok) allSuccess = false;
      }

      log("\n" + (allSuccess ? "🎉 เสร็จสิ้นทุก module!" : "⚠️ เสร็จสิ้น (บาง module ล้มเหลว)"));
      // invalidate cache เสมอหลัง sync — ป้องกัน dashboard แสดงข้อมูลเก่า
      invalidateElderlyCache();
      return { success: allSuccess, logs: logs };
    } finally {
      lock.releaseLock();
    }
  } catch (e) {
    console.error({step: "runFetch unexpected", moduleKey: moduleKey, errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
    log("❌ Unexpected error: " + e.message);
    return { success: false, logs: logs };
  }
}

/**
 * runFetchModule(session, moduleCfg, log) — ดึง module เดียวพร้อม retry
 *
 * @param {Object} session — session จาก doLogin()
 * @param {Object} moduleCfg — config จาก MODULE_REGISTRY {key, url, payload, referer, sheet}
 * @param {function(string): void} log — log callback
 * @return {boolean} true ถ้าสำเร็จ
 */
function runFetchModule(session, moduleCfg, log) {
  const MAX_RETRY   = CONFIG.MODULE_MAX_RETRY;
  const RETRY_DELAY = CONFIG.MODULE_RETRY_DELAY_MS;

  for (let attempt = 1; attempt <= MAX_RETRY; attempt++) {
    log("→ attempt " + attempt + "/" + MAX_RETRY + " — POST " + moduleCfg.url);
    const blob = fetchExcel(session, moduleCfg.url, moduleCfg.payload, moduleCfg.referer);

    if (!blob) {
      log("❌ ดึงไฟล์ไม่สำเร็จ (attempt " + attempt + ")");
      if (attempt < MAX_RETRY) {
        log("⏳ รอ " + (RETRY_DELAY / 1000) + " วินาที แล้วลองใหม่...");
        Utilities.sleep(RETRY_DELAY);
      }
      continue;
    }

    log("✅ ได้ไฟล์ Excel " + blob.getBytes().length + " bytes");
    log("→ แปลงและเขียนลง Sheet [" + moduleCfg.sheet + "]...");
    let count;
    try {
      count = parseAndStore(blob, moduleCfg.sheet, moduleCfg.headerRows);
    } catch (e) {
      log("❌ Parse Excel ล้มเหลว (attempt " + attempt + "): " + e.message);
      if (attempt < MAX_RETRY) {
        log("⏳ รอ " + (RETRY_DELAY / 1000) + " วินาที แล้วลองใหม่...");
        Utilities.sleep(RETRY_DELAY);
      }
      continue;
    }

    const now = new Date();
    updateMetaStatus(moduleCfg.key, now, "✅ สำเร็จ — " + count + " แถว");
    log("✅ เขียนข้อมูลสำเร็จ " + count + " แถว");
    log("🕐 อัปเดตเมื่อ: " + Utilities.formatDate(now, "Asia/Bangkok", "dd/MM/yyyy HH:mm:ss"));
    return true;
  }

  // หมด retry
  const ss    = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(moduleCfg.sheet);
  const hasOld = sheet && sheet.getLastRow() >= 2;
  if (hasOld) {
    log("⚠️ ดึงไม่สำเร็จ — ใช้ข้อมูลเก่าที่มีอยู่ใน Sheet");
    updateMetaStatus(moduleCfg.key, null, "⚠️ ดึงไม่สำเร็จ (ใช้ข้อมูลเก่า ณ " + getMetaValue(moduleCfg.key + "_updatedAt") + ")");
  } else {
    log("❌ ดึงไม่สำเร็จ — ไม่มีข้อมูลสำรองใน Sheet");
    updateMetaStatus(moduleCfg.key, null, "❌ ดึงไม่สำเร็จ ไม่มีข้อมูลสำรอง");
  }
  return false;
}

function logEntry(msg) {
  return {
    time: Utilities.formatDate(new Date(), "Asia/Bangkok", "HH:mm:ss"),
    msg:  msg,
  };
}

// ─────────────────────────────────────────────
//  Setup — รันครั้งแรกเท่านั้น
// ─────────────────────────────────────────────

/**
 * setCredentials()
 * บันทึก PID + Password ลง Script Properties (เข้ารหัสโดย Google)
 * รันครั้งเดียว — ไม่มีวันหมดอายุ ไม่ต้องทำซ้ำ
 *
 * ✅ ใช้ UI prompt รับ input ไม่ใส่ใน code → ป้องกัน leak ถ้า push git
 */
function setCredentials() {
  const ui = SpreadsheetApp.getUi();

  const pidRes = ui.prompt(
    'ตั้งค่า Credentials (1/2)',
    'กรอก PID สำหรับ 3doctor.hss.moph.go.th:',
    ui.ButtonSet.OK_CANCEL
  );
  if (pidRes.getSelectedButton() !== ui.Button.OK) {
    console.log('⚠️ ยกเลิกการตั้งค่า credentials');
    return;
  }
  const pwdRes = ui.prompt(
    'ตั้งค่า Credentials (2/2)',
    'กรอก Password:',
    ui.ButtonSet.OK_CANCEL
  );
  if (pwdRes.getSelectedButton() !== ui.Button.OK) {
    console.log('⚠️ ยกเลิกการตั้งค่า credentials');
    return;
  }

  const pid = (pidRes.getResponseText() || '').trim();
  const password = (pwdRes.getResponseText() || '').trim();
  if (!pid || !password) {
    ui.alert('❌ PID หรือ Password ว่าง — ไม่บันทึก');
    return;
  }

  PropertiesService.getScriptProperties().setProperties({
    [CONFIG.PROP_PID]:      pid,
    [CONFIG.PROP_PASSWORD]: password,
  });
  ui.alert('✅ บันทึก Credentials แล้ว\nรัน setupTrigger() เพื่อตั้ง auto-fetch');
  console.log('✅ บันทึก Credentials แล้ว (PID: ' + pid.substring(0, 3) + '...)');
}

/**
 * setupTrigger()
 * ตั้ง Time-driven Trigger ทุก 6 ชั่วโมง — รันแค่ครั้งเดียว
 */
function setupTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(t => ["fetchAndStore","fetchAll","retryFetch"].includes(t.getHandlerFunction()))
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("fetchAll").timeBased().everyHours(6).create();
  PropertiesService.getScriptProperties().deleteProperty(CONFIG.RETRY_COUNT_KEY);
  console.log("✅ ตั้ง Trigger ทุก 6 ชั่วโมงแล้ว + reset retry count");
}

/** testLogin() — ทดสอบ login อย่างเดียว */
function testLogin() {
  const props = PropertiesService.getScriptProperties();
  const session = doLogin(props.getProperty(CONFIG.PROP_PID), props.getProperty(CONFIG.PROP_PASSWORD));
  console.log(session ? "🎉 Login OK: " + session.ciSession.substring(0, 16) + "..." : "❌ Login FAILED");
}

function testGetElderlyScreened() {
  try {
    console.log("=== testGetElderlyScreened ===");
    var raw = getElderlyScreened(1, '', '');
    console.log("raw type: " + typeof raw);
    // getElderlyScreened return string (JSON.stringify) — parse ก่อนเข้าถึง field
    var result = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (result) {
      console.log("total: " + result.total + " | pages: " + result.pages + " | records: " + (result.records||[]).length);
      if (result.error) console.log("⚠️ error: " + result.error);
    } else {
      console.log("result is NULL");
    }
  } catch(e) {
    console.error({test: "testGetElderlyScreened", errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
  }
}

/** testGetElderlyJson() — รันใน Apps Script Editor เพื่อดู error จริง */
function testGetElderlyJson() {
  try {
    console.log("=== testGetElderlyJson ===");
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    console.log("Spreadsheet: " + ss.getName());
    console.log("Sheets: " + ss.getSheets().map(function(s){return s.getName();}).join(", "));

    var waitSheet   = ss.getSheetByName(CONFIG.ELDERLY_WAIT_SHEET);
    var screenSheet = ss.getSheetByName(CONFIG.ELDERLY_OK_SHEET);
    console.log("ELDERLY_WAIT_SHEET (" + CONFIG.ELDERLY_WAIT_SHEET + "): " + (waitSheet ? "FOUND rows=" + waitSheet.getLastRow() : "NOT FOUND"));
    console.log("ELDERLY_OK_SHEET   (" + CONFIG.ELDERLY_OK_SHEET   + "): " + (screenSheet ? "FOUND rows=" + screenSheet.getLastRow() : "NOT FOUND"));

    var result = getElderlyJson();
    console.log("getElderlyJson result type: " + typeof result);
    // Log summary เท่านั้น — ไม่ dump records (PDPA: เลขบัตร + ชื่อ-นามสกุล)
    if (result && typeof result === 'object') {
      var summary = {
        wait: result.wait ? {total: result.wait.total, updatedAt: result.wait.updatedAt} : null,
        screened: result.screened ? {
          total: result.screened.total,
          updatedAt: result.screened.updatedAt,
          normalCount: result.screened.summary && result.screened.summary.normal,
          riskCount: result.screened.summary && result.screened.summary.risk,
        } : null,
      };
      console.log({step: "testGetElderlyJson", summary: summary});
    }
  } catch(e) {
    console.error({test: "testGetElderlyJson", errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
  }
}
/** testApi() — ทดสอบ JSON output */
function testApi() {
  const ncds = getNcdsJson();
  console.log("NCDs: " + ncds.total + " | " + ncds.updatedAt);
  const carb = getCarbJson();
  console.log("CARB: " + carb.total + " | " + carb.updatedAt);
}

/**
 * testResolveModules() — ตรวจ MODULE_REGISTRY + MODULE_GROUPS
 * รันใน Apps Script Editor → ดู Logger เพื่อยืนยัน resolve ถูกต้อง
 * Expected:
 *   ALL:     NCDS,CARB,ELDERLY_WAIT,ELDERLY_OK
 *   ELDERLY: ELDERLY_WAIT,ELDERLY_OK
 *   NCDS:    NCDS
 *   INVALID: null ✓
 */
function testResolveModules() {
  console.log("=== testResolveModules ===");
  var all = resolveModules("ALL");
  console.log("ALL:     " + (all ? all.map(function(m){return m.key;}).join(",") : "null"));
  var elderly = resolveModules("ELDERLY");
  console.log("ELDERLY: " + (elderly ? elderly.map(function(m){return m.key;}).join(",") : "null"));
  var ncds = resolveModules("NCDS");
  console.log("NCDS:    " + (ncds ? ncds.map(function(m){return m.key;}).join(",") : "null"));
  var invalid = resolveModules("XXX");
  console.log("INVALID: " + (invalid === null ? "null ✓" : "BUG ✗"));
  console.log("=== total modules in registry: " + Object.keys(MODULE_REGISTRY).length + " ===");
}