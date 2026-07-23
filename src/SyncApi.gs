// ============================================================
//  SyncApi.gs — Sync console endpoints (called from sync.html via google.script.run)
//  Phase 2/4 (Option C): replaced PIN-based auth with session token + requireAuth.
//  - getSyncStatus(sessionToken): read META status for all 4 modules
//  - runFetch(sessionToken, moduleKey): UI-triggered fetch + LockService
//  - runFetchModule(session, moduleCfg, log): per-module fetch with retry
//  - logEntry: timestamp + msg formatter for UI log panel
// ============================================================

// ─────────────────────────────────────────────
//  Sync Page API  — เรียกจาก sync.html
// ─────────────────────────────────────────────

/**
 * getSyncStatus(sessionToken) — ดูสถานะปัจจุบันของทั้ง 4 module
 *
 * Phase 2/4: replaces old `getSyncStatus(pin)`. Requires SUPER_ADMIN role.
 *
 * @param {string} sessionToken - Token from frontend localStorage
 * @return {Object} Module status map, or {error: 'unauthorized'}
 */
function getSyncStatus(sessionToken) {
  const user = requireAuth(sessionToken, ROLES.SUPER_ADMIN);
  if (!user) return { error: "unauthorized" };

  const result = {};
  [CONFIG.NCDS_META_KEY, CONFIG.CARB_META_KEY,
   CONFIG.ELDERLY_WAIT_KEY, CONFIG.ELDERLY_OK_KEY].forEach(function(key) {
    result[key] = {
      updatedAt:  getMetaValue(key + "_updatedAt"),
      lastStatus: getMetaValue(key + "_lastStatus"),
      lastRun:    getMetaValue(key + "_lastRun"),
    };
  });
  appendAudit(user.email, user.unit_code || 'ALL', 'VIEW_SYNC_STATUS', '');
  return result;
}

/**
 * runFetch(sessionToken, moduleKey) — รัน fetch พร้อมเก็บ logs แล้วคืนค่า
 *
 * Phase 2/4: replaces old `runFetch(pin, moduleKey)`. Requires SUPER_ADMIN role.
 *
 * ใช้ LockService เพื่อป้องกัน race condition กับ fetchAll/retryFetch ที่อาจทำงานพร้อมกัน
 * Top-level try/catch เพื่อ ensure return type consistent (ไม่ throw ออกไป sync.html)
 *
 * @param {string} sessionToken - Token from frontend localStorage
 * @param {string} moduleKey — NCDS | CARB | ELDERLY_WAIT | ELDERLY_OK | ELDERLY | ALL
 * @return {{success: boolean, logs: Array.<{time: string, msg: string}>}}
 */
function runFetch(sessionToken, moduleKey) {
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
    log("   โดย: " + user.email);

    appendAudit(user.email, user.unit_code || 'ALL', 'RUN_FETCH', moduleKey);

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
        // Phase 5: build unitNameToCode from UNITS sheet for code-based scoping
        var units = readUnits();
        var nameToCode = { map: {} };
        units.forEach(function(u) { if (u.name) nameToCode.map[u.name.trim()] = u.code; });
        const ok = runFetchModule(session, moduleCfg, log, { map: {} }, nameToCode);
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
 * @param {Object} moduleCfg — config จาก MODULE_REGISTRY {key, url, payload, referer, sheet}
 * @param {function(string): void} log — log callback
 * @return {boolean} true ถ้าสำเร็จ
 */
function runFetchModule(session, moduleCfg, log, screenerUnitMapRef, unitNameToCodeRef) {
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
      count = parseAndStore(blob, moduleCfg.sheet, moduleCfg.headerRows, getUnitSource(moduleCfg.key), screenerUnitMapRef, unitNameToCodeRef);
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
    time: new Date().toLocaleTimeString('th-TH', {
      hour12: false,
      timeZone: 'Asia/Bangkok',
    }),
    msg:  msg,
  };
}
