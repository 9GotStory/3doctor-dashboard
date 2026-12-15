// ============================================================
//  SyncApi.gs — Sync console endpoints (JSON API, called from React frontend)
//  - getSyncStatus(sessionToken, budgetYear): read year-specific META status for all 4 modules
//  - runFetch(sessionToken, moduleKey, budgetYear): UI-triggered fetch + LockService
//  - runFetchModule(session, moduleCfg, log): per-module fetch with retry + PII-masked log callback
//  - logEntry: timestamp + msg formatter for UI log panel
// ============================================================

// ─────────────────────────────────────────────
//  Sync API  — JSON responses via handleApiRequest dispatch
// ─────────────────────────────────────────────

/**
 * getSyncStatus(sessionToken, budgetYear) — ดูสถานะปัจจุบันของทั้ง 4 module ตามปีงบประมาณ
 *
 * Requires SUPER_ADMIN role.
 *
 * @param {string} sessionToken - Token from frontend sessionStorage
 * @param {string|number} [budgetYear] - Optional 4-digit Thai fiscal year (defaults to defaultBudgetYear)
 * @return {Object} Module status map + fiscal year metadata, or {error: string}
 */
function getSyncStatus(sessionToken, budgetYear) {
  const user = requireAuth(sessionToken, ROLES.SUPER_ADMIN);
  if (!user) return { error: "unauthorized" };

  let requestedYear = null;
  if (budgetYear !== undefined && budgetYear !== null && budgetYear !== '') {
    requestedYear = normalizeBudgetYear(budgetYear);
    if (!requestedYear) return { error: "invalid budgetYear" };
  }

  const yearsInfo = getBudgetYearsInfo();
  const year = requestedYear || yearsInfo.defaultBudgetYear;

  const result = {
    budgetYear:        year,
    currentBudgetYear: yearsInfo.currentBudgetYear,
    availableYears:    yearsInfo.availableYears,
    syncedYears:       yearsInfo.syncedYears,
  };
  [CONFIG.NCDS_META_KEY, CONFIG.CARB_META_KEY,
   CONFIG.ELDERLY_WAIT_KEY, CONFIG.ELDERLY_OK_KEY].forEach(function(baseKey) {
    const metaKey = getMetaKeyForYear(baseKey, year);
    result[baseKey] = {
      updatedAt:  getMetaValue(metaKey + "_updatedAt"),
      lastStatus: getMetaValue(metaKey + "_lastStatus"),
      lastRun:    getMetaValue(metaKey + "_lastRun"),
    };
  });
  appendAudit(user.email, user.tambon || 'ALL', 'VIEW_SYNC_STATUS', year);
  return result;
}

/**
 * runFetch(sessionToken, moduleKey, budgetYear) — รัน fetch พร้อมเก็บ logs แล้วคืนค่า
 *
 * Requires SUPER_ADMIN role.
 *
 * ใช้ LockService เพื่อป้องกัน race condition กับ fetchAll/retryFetch ที่อาจทำงานพร้อมกัน
 * Top-level try/catch เพื่อ ensure return type consistent (ไม่ throw ออกไป caller)
 *
 * @param {string} sessionToken - Token from frontend sessionStorage
 * @param {string} moduleKey — NCDS | CARB | ELDERLY_WAIT | ELDERLY_OK | ELDERLY | ALL
 * @param {string|number} [budgetYear] — Optional 4-digit Thai fiscal year (defaults to getCurrentBudgetYear())
 * @return {{success: boolean, budgetYear?: string, logs: Array.<{time: string, msg: string}>}}
 */
function runFetch(sessionToken, moduleKey, budgetYear) {
  const user = requireAuth(sessionToken, ROLES.SUPER_ADMIN);
  if (!user) {
    return { success: false, logs: [logEntry("❌ unauthorized — ต้องการสิทธิ์ SUPER_ADMIN")] };
  }

  const logs = [];
  function log(msg) {
    logs.push(logEntry(msg));
    console.log(msg);
  }

  // Top-level try/catch — ทุก error ต้อง return {success, logs} ไม่ใช่ throw
  // เพื่อให้ caller ได้ response เสมอ (ไม่ network error)
  try {
    // Validate / resolve target budgetYear (defaults to current Thai fiscal year)
    let year;
    if (budgetYear === undefined || budgetYear === null || budgetYear === '') {
      year = getCurrentBudgetYear();
    } else {
      year = normalizeBudgetYear(budgetYear);
      if (!year) {
        log("❌ ปีงบประมาณไม่ถูกต้อง (invalid budgetYear): " + maskPII(String(budgetYear)).substring(0, 50));
        return { success: false, logs: logs };
      }
    }

    // Resolve modules จาก registry สำหรับปีงบประมาณที่เลือก — จะ throw ถ้ามี config mismatch
    let modules;
    try {
      modules = resolveModules(moduleKey, year);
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
    log("▶ เริ่ม runFetch [" + moduleKey + "] ปีงบประมาณ " + year + " — " + modules.length + " modules "
        + Utilities.formatDate(new Date(), "Asia/Bangkok", "dd/MM/yyyy HH:mm:ss"));
    log("════════════════════════════════");
    log("   modules: " + modules.map(function(m){ return (m.metaKey || m.key) + " → " + m.sheet; }).join(", "));
    log("   โดย: " + user.email);

    appendAudit(user.email, user.tambon || 'ALL', 'RUN_FETCH', moduleKey + ' [' + year + ']');

    // LockService — ป้องกัน concurrent writes กับ fetchAll/retryFetch
    const lock = LockService.getScriptLock();
    try {
      lock.waitLock(CONFIG.LOCK_TIMEOUT_MS);
    } catch (e) {
      log("⚠️ ไม่ได้รับ lock ภายใน " + (CONFIG.LOCK_TIMEOUT_MS / 1000) + "s — อาจมี sync อื่นกำลังทำงาน");
      return { success: false, logs: logs };
    }

    try {
      // Login ครั้งเดียว — ส่ง log callback เพื่อแสดง PII-masked diagnostics บน Sync Console
      log("→ กำลัง Login...");
      const session = doLogin(pid, password, log);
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
        log("\n── [" + (moduleCfg.metaKey || moduleCfg.key) + " → " + moduleCfg.sheet + "] เริ่มดึงข้อมูล ──");
        // Tambon-based scoping: no unit_code mapping needed
        const ok = runFetchModule(session, moduleCfg, log);
        if (!ok) allSuccess = false;
      }

      log("\n" + (allSuccess ? "🎉 เสร็จสิ้นทุก module!" : "⚠️ เสร็จสิ้น (บาง module ล้มเหลว)"));
      // invalidate cache เสมอหลัง sync — ป้องกัน dashboard แสดงข้อมูลเก่า
      invalidateElderlyCache();
      return { success: allSuccess, budgetYear: year, logs: logs };
    } finally {
      lock.releaseLock();
    }
  } catch (e) {
    console.error(e);
    console.error({step: "runFetch unexpected", moduleKey: moduleKey});
    log("❌ Unexpected error: " + e.message);
    return { success: false, logs: logs };
  }
}

/**
 * runFetchModule(session, moduleCfg, log) — ดึง module เดียวพร้อม retry
 *
 * @param {Object} session — session จาก doLogin()
 * @param {Object} moduleCfg — config จาก resolveModules {key, metaKey, url, payload, referer, sheet, headerRows}
 * @param {function(string): void} log — log callback (receives PII-masked diagnostics)
 * @return {boolean} true ถ้าสำเร็จ
 */
function runFetchModule(session, moduleCfg, log) {
  const MAX_RETRY   = CONFIG.MODULE_MAX_RETRY;
  const RETRY_DELAY = CONFIG.MODULE_RETRY_DELAY_MS;
  const metaKey     = moduleCfg.metaKey || moduleCfg.key;

  for (let attempt = 1; attempt <= MAX_RETRY; attempt++) {
    log("→ attempt " + attempt + "/" + MAX_RETRY + " — POST " + moduleCfg.url);
    const blob = fetchExcel(session, moduleCfg.url, moduleCfg.payload, moduleCfg.referer, log);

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
    updateMetaStatus(metaKey, now, "✅ สำเร็จ — " + count + " แถว");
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
    updateMetaStatus(metaKey, null, "⚠️ ดึงไม่สำเร็จ (ใช้ข้อมูลเก่า ณ " + getMetaValue(metaKey + "_updatedAt") + ")");
  } else {
    log("❌ ดึงไม่สำเร็จ — ไม่มีข้อมูลสำรองใน Sheet");
    updateMetaStatus(metaKey, null, "❌ ดึงไม่สำเร็จ ไม่มีข้อมูลสำรอง");
  }
  return false;
}

function logEntry(msg) {
  return {
    time: new Date().toLocaleTimeString('th-TH', {
      hour12: false,
      timeZone: 'Asia/Bangkok',
    }),
    msg:  msg,
  };
}
