// ============================================================
//  3Doctor Dashboard — Apps Script
//  Version: 4.0.0  (Multi-module: NCDs + CARB + ผู้สูงอายุ)
//  สสอ.สอง — อำเภอสอง จังหวัดแพร่
// ============================================================

// ─────────────────────────────────────────────
//  CONFIG  (แก้ค่าตรงนี้เท่านั้น) — frozen เพื่อป้องกัน accidental mutation
// ─────────────────────────────────────────────
const CONFIG = Object.freeze({
  BASE_URL:   "https://3doctor.hss.moph.go.th",
  LOGIN_PAGE: "https://3doctor.hss.moph.go.th/main/login",
  LOGIN_URL:  "https://3doctor.hss.moph.go.th/main/checkLogin",

  // NCDs
  NCDS_EXPORT_URL:     "https://3doctor.hss.moph.go.th/main/export-osm-ncds",
  NCDS_EXPORT_PAYLOAD: "report_pv=54-%E0%B9%81%E0%B8%9E%E0%B8%A3%E0%B9%88" +
                       "&report_ap=5406-%E0%B8%AA%E0%B8%AD%E0%B8%87" +
                       "&report_tb=&report_hosp=&report_budget=2569",
  NCDS_SHEET_NAME:     "NCDS_DATA",
  NCDS_META_KEY:       "NCDS",

  // CARB (ชวนนับคาร์บ)
  CARB_EXPORT_URL:     "https://3doctor.hss.moph.go.th/main/export-carb-health",
  CARB_EXPORT_PAYLOAD: "report_pv=54-%E0%B9%81%E0%B8%9E%E0%B8%A3%E0%B9%88" +
                       "&report_ap=5406-%E0%B8%AA%E0%B8%AD%E0%B8%87" +
                       "&report_tb=&report_hosp=",
  CARB_SHEET_NAME:     "CARB_DATA",
  CARB_META_KEY:       "CARB",

  // ผู้สูงอายุ — รอคัดกรอง
  ELDERLY_WAIT_URL:     "https://3doctor.hss.moph.go.th/main/export-elderly-wait",
  ELDERLY_WAIT_PAYLOAD: "bgYear=2569&report_pv=54-%E0%B9%81%E0%B8%9E%E0%B8%A3%E0%B9%88" +
                        "&report_ap=5406-%E0%B8%AA%E0%B8%AD%E0%B8%87&report_tb=&report_hosp=",
  ELDERLY_WAIT_SHEET:   "ELDERLY_WAIT",
  ELDERLY_WAIT_KEY:     "ELDERLY_WAIT",

  // ผู้สูงอายุ — ผลการคัดกรอง
  ELDERLY_OK_URL:       "https://3doctor.hss.moph.go.th/main/export-elderly-success",
  ELDERLY_OK_PAYLOAD:   "bgYear=2569&report_pv=54-%E0%B9%81%E0%B8%9E%E0%B8%A3%E0%B9%88" +
                        "&report_ap=5406-%E0%B8%AA%E0%B8%AD%E0%B8%87&report_tb=&report_hosp=",
  ELDERLY_OK_SHEET:     "ELDERLY_OK",
  ELDERLY_OK_KEY:       "ELDERLY_OK",

  // Shared
  PROP_PID:      "LOGIN_PID",
  PROP_PASSWORD: "LOGIN_PASSWORD",
  META_SHEET:    "META",

  // Auto-retry: key เก็บ trigger ID ไว้ลบทีหลัง
  RETRY_TRIGGER_KEY: "RETRY_TRIGGER_ID",
  RETRY_DELAY_MIN:   10,   // ลองใหม่หลังจาก 10 นาที
  RETRY_MAX:         5,    // ลองสูงสุด 5 ครั้ง (เว้นการ trigger ปกติทุก 6 ชม.)
  RETRY_COUNT_KEY:   "RETRY_COUNT",

  // Per-module fetch tuning (single source of truth สำหรับ timing/retry)
  MODULE_MAX_RETRY:        2,     // retry ภายใน function ต่อ module
  MODULE_RETRY_DELAY_MS:   5000,  // ระหว่าง retry ภายใน function
  INTER_MODULE_DELAY_MS:   2000,  // พักระหว่าง module เพื่อ reduce server load

  // Lock timeout (ms) — LockService สำหรับป้องกัน concurrent writes
  LOCK_TIMEOUT_MS:         30000,
});

// ─────────────────────────────────────────────
//  doGet — serve HTML Dashboard
// ─────────────────────────────────────────────
function doGet(e) {
  var page  = (e && e.parameter && e.parameter.page) ? e.parameter.page : 'index';
  var file  = (page === 'sync') ? 'sync' : 'index';
  var title = (page === 'sync') ? 'Sync Console — สสอ.สอง' : 'Dashboard อสม. — สสอ.สอง';
  return HtmlService.createHtmlOutputFromFile(file)
    .setTitle(title)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

// ─────────────────────────────────────────────
//  Client API — เรียกผ่าน google.script.run
// ─────────────────────────────────────────────
function getNcdsJson() {
  try { return buildResponse(CONFIG.NCDS_SHEET_NAME, CONFIG.NCDS_META_KEY); }
  catch(e) { return { error: e.message }; }
}
function getCarbJson() {
  try { return buildResponse(CONFIG.CARB_SHEET_NAME, CONFIG.CARB_META_KEY); }
  catch(e) { return { error: e.message }; }
}
/**
 * getElderlyJson() — โหลด KPI + charts summary + wait records
 * (ไม่รวม screened records เพื่อลดขนาด payload)
 */
function getElderlyJson() {
  try {
    // ตรวจ CacheService ก่อน (~6 วินาที แทนที่ 8+ วินาที)
    var cache = CacheService.getScriptCache();
    var cached = cache.get('elderlyJson');
    if (cached) {
      console.log({step: "getElderlyJson", status: "cache HIT"});
      return JSON.parse(cached);
    }
    console.log({step: "getElderlyJson", status: "cache MISS — reading Sheet"});

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var meta = ss.getSheetByName(CONFIG.META_SHEET);

    function getMetaTs(key) {
      if (!meta) return "-";
      var vals = meta.getDataRange().getDisplayValues();
      for (var i = 0; i < vals.length; i++) {
        if (vals[i][0] === key + "_updatedAt") return (vals[i][1] || "-").trim();
        if (vals[i][0] === key + "_lastStatus") continue;
      }
      return "-";
    }
    function getMetaStatus(key) {
      if (!meta) return "unknown";
      var vals = meta.getDataRange().getDisplayValues();
      for (var i = 0; i < vals.length; i++) {
        if (vals[i][0] === key + "_lastStatus") return (vals[i][1] || "unknown").trim();
      }
      return "unknown";
    }

    // ── Wait records (1,473 rows × 11 fields ≈ 700 KB) ──
    var waitResult = buildResponse(CONFIG.ELDERLY_WAIT_SHEET, CONFIG.ELDERLY_WAIT_KEY);

    // ── Screened: aggregate only — ไม่ส่ง records ──
    var screenSheet = ss.getSheetByName(CONFIG.ELDERLY_OK_SHEET);
    var screenedResult;
    if (!screenSheet || screenSheet.getLastRow() < 2) {
      screenedResult = { error: "ยังไม่มีข้อมูลผลการคัดกรอง", total: 0, updatedAt: "-", summary: null };
    } else {
      var lastRow = screenSheet.getLastRow();
      var headers = screenSheet.getRange(1, 1, 1, screenSheet.getLastColumn()).getValues()[0];
      var data    = screenSheet.getRange(2, 1, lastRow - 1, screenSheet.getLastColumn()).getValues();
      var rows    = data.filter(function(r) { return r[0] !== "" && r[0] !== null; });

      var colIdx = {};
      headers.forEach(function(h, i) { if (h) colIdx[h] = i; });

      var tambons = {}, dimCounts = {}, normalCount = 0, riskCount = 0;

      rows.forEach(function(r) {
        var tambon  = r[colIdx['ตำบล']]   || '';
        var summary = r[colIdx['สรุปผล']] || '';
        if (summary === 'ปกติ')  normalCount++;
        if (summary === 'เสี่ยง') riskCount++;
        if (!tambons[tambon]) tambons[tambon] = { normal: 0, risk: 0 };
        if (summary === 'ปกติ')  tambons[tambon].normal++;
        if (summary === 'เสี่ยง') tambons[tambon].risk++;

        headers.forEach(function(h, ci) {
          if (!h) return;
          var isDim = (h === 'ผลการคัดกรอง_ด้านที่ 1') || (h.match && h.match(/^ด้านที่\s*\d+$/) && ci >= 10 && ci <= 18);
          if (!isDim) return;
          if (!dimCounts[h]) dimCounts[h] = { total: 0, risk: 0 };
          if (r[ci] === 'ปกติ' || r[ci] === 'เสี่ยง') {
            dimCounts[h].total++;
            if (r[ci] === 'เสี่ยง') dimCounts[h].risk++;
          }
        });
      });

      var tambonArr = Object.keys(tambons).sort().map(function(t) {
        return { name: t, normal: tambons[t].normal, risk: tambons[t].risk };
      });

      screenedResult = {
        total:      rows.length,
        updatedAt:  getMetaTs(CONFIG.ELDERLY_OK_KEY),
        lastStatus: getMetaStatus(CONFIG.ELDERLY_OK_KEY),
        summary: { normal: normalCount, risk: riskCount, tambons: tambonArr, dimCounts: dimCounts },
      };
    }

    var result = {
      wait:     waitResult || { error: "ไม่มีข้อมูลรอคัดกรอง", records: [], total: 0, updatedAt: "-" },
      screened: screenedResult,
    };
    // cache 10 นาที (CacheService สูงสุด 6 ชม. แต่ข้อมูลเปลี่ยนบ่อย)
    try { cache.put('elderlyJson', JSON.stringify(result), 600); } catch(ce) {}
    return result;
  } catch(e) {
    console.error({step: "getElderlyJson", errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
    return { error: e.message };
  }
}

/**
 * getElderlyScreened(page, tambon, result) — paginated screened records
 * page: 1-based, PAGE_SIZE=50
 */
// แปลงวันเกิด → ปี พ.ศ. เท่านั้น
// รองรับ: Date object, "2492-11-30T00:00:00.000Z", "30-11-2492", "30/11/2492"
function formatBirthYear(v) {
  if (!v) return '';
  var y;
  if (v instanceof Date) {
    y = v.getFullYear();
    // ถ้า Sheets เก็บ CE 2492 (แปลง พ.ศ. ผิด) → ไม่บวก 543
    return (y < 2400 ? y + 543 : y).toString();
  }
  var s = String(v).trim();
  // ISO: "2492-11-30T..." หรือ "1949-11-30T..."
  var iso = s.match(/^(\d{4})-\d{2}-\d{2}/);
  if (iso) {
    y = parseInt(iso[1]);
    return (y < 2400 ? y + 543 : y).toString();
  }
  // dd-mm-yyyy หรือ dd/mm/yyyy
  var dmy = s.match(/^\d{1,2}[-\/]\d{1,2}[-\/](\d{4})$/);
  if (dmy) {
    y = parseInt(dmy[1]);
    return (y < 2400 ? y + 543 : y).toString();
  }
  return s;
}

// Mask ชื่อ-นามสกุล: แสดงตัวแรก + *** + ตัวสุดท้าย
// เช่น "พัชนี ศรีนาราง" → "พ***ี ศ*****ง"
function maskName(fullName) {
  if (!fullName) return '';
  return fullName.split(' ').map(function(part) {
    if (!part) return '';
    var chars = Array.from(part); // รองรับ UTF-16 surrogate pairs
    if (chars.length <= 1) return part;
    if (chars.length === 2) return chars[0] + '*';
    return chars[0] + '*'.repeat(chars.length - 2) + chars[chars.length - 1];
  }).join(' ');
}

function getElderlyScreened(page, tambon, resultFilter) {
  try {
    var PAGE_SIZE = 50;
    // Cache key รวม filter params — expire 5 นาที
    var cacheKey = 'eScr_' + (page||1) + '_' + (tambon||'') + '_' + (resultFilter||'');
    var sCache   = CacheService.getScriptCache();
    var hit      = sCache.get(cacheKey);
    if (hit) { console.log({step: "getElderlyScreened cache HIT", key: cacheKey}); return hit; }

    var ss    = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(CONFIG.ELDERLY_OK_SHEET);
    if (!sheet || sheet.getLastRow() < 2)
      return { records: [], total: 0, page: 1, pages: 0 };

    // อ่าน header row เพื่อ map ชื่อ → index
    var lastCol = sheet.getLastColumn();
    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var colIdx  = {};
    headers.forEach(function(h, i) { if (h) colIdx[h] = i; });

    // ตรวจสอบ column ที่ต้องการมีอยู่
    var needCols = ['คำนำหน้า','ชื่อ-นามสกุล','วัน/เดือน/ปี(เกิด)','ตำบล','สรุปผล','ผู้คัดกรอง'];
    var missing  = needCols.filter(function(k){ return colIdx[k] === undefined; });
    if (missing.length > 0) {
      console.error({step: "getElderlyScreened", msg: "Missing columns",
                     missing: missing, available: Object.keys(colIdx)});
      return { error: "ไม่พบ column: " + missing.join(', '), records: [], total: 0, page: 1, pages: 0 };
    }

    // หา index จริง (0-based) แล้วอ่าน 1 ครั้ง spanning ช่วง col ที่ต้องการ
    var iPrefix  = colIdx['คำนำหน้า'];
    var iFull    = colIdx['ชื่อ-นามสกุล'];
    var iBirth   = colIdx['วัน/เดือน/ปี(เกิด)'];
    var iTambon  = colIdx['ตำบล'];
    var iResult  = colIdx['สรุปผล'];
    var iScreener= colIdx['ผู้คัดกรอง'];

    var lastRow    = sheet.getLastRow();
    var numRows    = lastRow - 1;
    var neededCols = [iPrefix, iFull, iBirth, iTambon, iResult, iScreener];
    var startCol   = Math.min.apply(null, neededCols); // 0-based
    var endCol     = Math.max.apply(null, neededCols); // 0-based
    var spanCols   = endCol - startCol + 1;

    // อ่าน Sheet 1 ครั้งเดียว — ลด API calls จาก 6 → 1
    var raw = sheet.getRange(2, startCol + 1, numRows, spanCols).getValues();
    var iP = iPrefix   - startCol;
    var iF = iFull     - startCol;
    var iB = iBirth    - startCol;
    var iT = iTambon   - startCol;
    var iR = iResult   - startCol;
    var iS = iScreener - startCol;

    var names     = raw.map(function(r){ return r[iF]; });
    var prefixes  = raw.map(function(r){ return r[iP]; });
    var births    = raw.map(function(r){ return r[iB]; });
    var tambons   = raw.map(function(r){ return r[iT]; });
    var results   = raw.map(function(r){ return r[iR]; });
    var screeners = raw.map(function(r){ return r[iS]; });

    // filter
    var indices = [];
    for (var i = 0; i < names.length; i++) {
      if (!names[i] && names[i] !== 0) continue;
      if (tambon       && tambons[i] !== tambon)       continue;
      if (resultFilter && results[i] !== resultFilter) continue;
      indices.push(i);
    }

    var total  = indices.length;
    var pages  = Math.max(1, Math.ceil(total / PAGE_SIZE));
    var p      = Math.max(1, Math.min(page || 1, pages));
    var sliced = indices.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE);

    var records = sliced.map(function(i) {
      return {
        prefix:   prefixes[i]  || '',
        name:     names[i]     || '',
        birth:    formatBirthYear(births[i]),
        tambon:   tambons[i]   || '',
        screener: screeners[i] || '',
      };
    });

    var out = JSON.stringify({ records: records, total: total, page: p, pages: pages });
    try { sCache.put(cacheKey, out, 300); } catch(ce) {} // 5 นาที
    return out;
  } catch(e) {
    console.error({step: "getElderlyScreened", errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
    return JSON.stringify({ error: e.message, records: [], total: 0, page: 1, pages: 0 });
  }
}

function buildResponse(sheetName, metaKey) {
  const ss   = SpreadsheetApp.getActiveSpreadsheet();
  const ds   = ss.getSheetByName(sheetName);
  const meta = ss.getSheetByName(CONFIG.META_SHEET);

  if (!ds) return { error: "ยังไม่มีข้อมูล กรุณารัน fetchAll() ก่อน" };
  const lastRow = ds.getLastRow();
  if (lastRow < 2) return { error: "ข้อมูลในชีทว่างเปล่า" };

  const headers = ds.getRange(1, 1, 1, ds.getLastColumn()).getValues()[0];
  const rows    = ds.getRange(2, 1, lastRow - 1, ds.getLastColumn()).getValues();
  const records = rows
    .filter(r => r[0] !== "" && r[0] !== null)
    .map(r => { const o = {}; headers.forEach((h, i) => { o[h] = r[i]; }); return o; });

  let updatedAt = "-", lastStatus = "unknown";
  if (meta) {
    meta.getDataRange().getDisplayValues().forEach(row => {
      if (row[0] === metaKey + "_updatedAt")  updatedAt  = (row[1] || "-").trim();
      if (row[0] === metaKey + "_lastStatus") lastStatus = row[1] || "unknown";
    });
  }
  return { updatedAt, lastStatus, total: records.length, records };
}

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

function invalidateElderlyCache() {
  try {
    var cache = CacheService.getScriptCache();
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
  var status = getMetaValue(metaKey + "_lastStatus");
  return status.startsWith("✅");
}

/**
 * scheduleRetry()
 * ตั้ง one-time trigger ให้ retryFetch() ทำงานใน 10 นาที
 * ถ้ามี retry trigger เดิมอยู่ → ลบก่อนแล้วตั้งใหม่
 * จะไม่ตั้งถ้า retry count เกิน MAX แล้ว
 */
function scheduleRetry() {
  var props      = PropertiesService.getScriptProperties();
  var retryCount = parseInt(props.getProperty(CONFIG.RETRY_COUNT_KEY) || "0", 10);

  if (retryCount >= CONFIG.RETRY_MAX) {
    console.error({step: "scheduleRetry", msg: "Max retries reached — system failing",
                   retryCount: retryCount, max: CONFIG.RETRY_MAX});
    updateMetaStatus(CONFIG.NCDS_META_KEY, null,
      "❌ หยุดลองใหม่แล้ว (เกิน " + CONFIG.RETRY_MAX + " ครั้ง) — โปรดตรวจสอบที่หน้า Sync");
    return;
  }

  cancelRetry(); // ลบ trigger เก่าก่อน

  var trigger = ScriptApp.newTrigger("retryFetch")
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
  var props     = PropertiesService.getScriptProperties();
  var triggerId = props.getProperty(CONFIG.RETRY_TRIGGER_KEY);
  if (!triggerId) return;

  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getUniqueId() === triggerId) {
      ScriptApp.deleteTrigger(t);
      console.log({step: "cancelRetry", deleted: triggerId});
    }
  });
  props.deleteProperty(CONFIG.RETRY_TRIGGER_KEY);
}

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

// อ่าน updatedAt เก่าจาก META
function getLastUpdated(metaKey) {
  var ss   = SpreadsheetApp.getActiveSpreadsheet();
  var meta = ss.getSheetByName(CONFIG.META_SHEET);
  if (!meta) return "-";
  var data = meta.getDataRange().getDisplayValues();
  for (var i = 0; i < data.length; i++) {
    if (data[i][0] === metaKey + "_updatedAt") return (data[i][1] || "-");
  }
  return "-";
}

// Alias สำหรับ backward compat
function fetchAndStore() { fetchAll(); }

// ─────────────────────────────────────────────
//  Step 1: Auto-Login (GET csrf → POST login)
// ─────────────────────────────────────────────
function doLogin(pid, password) {
  // 1a: GET หน้า login → รับ csrf_token จาก HTML + cookie เริ่มต้น
  console.log("→ GET หน้า login...");
  let loginPageRes;
  try {
    loginPageRes = UrlFetchApp.fetch(CONFIG.LOGIN_PAGE, {
      method: "GET",
      headers: { "User-Agent": "Mozilla/5.0" },
      muteHttpExceptions: true,
      followRedirects: true,
    });
  } catch (e) {
    console.error({step: "doLogin GET login page", errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
    return null;
  }

  if (loginPageRes.getResponseCode() !== 200) {
    console.error({step: "doLogin GET login page", status: loginPageRes.getResponseCode()});
    return null;
  }

  // แยก csrf_token จาก hidden input
  const html = loginPageRes.getContentText();
  const csrfMatch = html.match(/name=["']csrf_token["'][^>]*value=["']([a-f0-9]+)["']/i)
                 || html.match(/value=["']([a-f0-9]{32})["'][^>]*name=["']csrf_token["']/i);
  if (!csrfMatch) {
    console.error({step: "doLogin csrf_token", msg: "csrf_token not found in HTML", snippet: html.substring(0, 400)});
    return null;
  }
  const csrfToken = csrfMatch[1];
  console.log("   csrf_token: " + csrfToken);

  // แยก cookie จาก login page
  const pageCookies = extractCookies(loginPageRes);
  console.log("   page cookies: " + JSON.stringify(Object.keys(pageCookies)));

  // 1b: POST checkLogin
  console.log("→ POST checkLogin...");
  const payload = "csrf_token=" + encodeURIComponent(csrfToken) +
                  "&pid="        + encodeURIComponent(pid) +
                  "&password="   + encodeURIComponent(password);

  let loginRes;
  try {
    loginRes = UrlFetchApp.fetch(CONFIG.LOGIN_URL, {
      method: "POST",
      headers: {
        "Content-Type":    "application/x-www-form-urlencoded; charset=UTF-8",
        "Cookie":          buildCookieHeader(pageCookies),
        "User-Agent":      "Mozilla/5.0",
        "X-Requested-With":"XMLHttpRequest",
        "Referer":         CONFIG.LOGIN_PAGE,
        "Origin":          CONFIG.BASE_URL,
      },
      payload:          payload,
      muteHttpExceptions: true,
      followRedirects:  false,  // อย่า follow เพื่อจับ Set-Cookie
    });
  } catch (e) {
    console.error({step: "doLogin POST checkLogin", errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
    return null;
  }

  console.log({step: "doLogin checkLogin", status: loginRes.getResponseCode(), body: loginRes.getContentText().substring(0, 200)});

  // รวม cookie เก่า + cookie ใหม่จาก response
  const newCookies = extractCookies(loginRes);
  const allCookies = Object.assign({}, pageCookies, newCookies);
  console.log("   all cookies: " + JSON.stringify(Object.keys(allCookies)));

  if (!allCookies["ci_session"]) {
    console.error({step: "doLogin", msg: "ci_session cookie missing — login failed"});
    return null;
  }

  return {
    ciSession:  allCookies["ci_session"],
    csrfCookie: allCookies["csrf_cookie_name"] || "",
    allCookies: allCookies,
  };
}

// ─────────────────────────────────────────────
//  Step 2: Fetch Excel (2-step: POST→JSON → GET file)
// ─────────────────────────────────────────────
function fetchExcel(session, exportUrl, exportPayload, refererPath) {
  const cookieHeader = buildCookieHeader(session.allCookies);
  const commonHeaders = {
    "Cookie":          cookieHeader,
    "User-Agent":      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept-Language": "th-TH,th;q=0.9",
    "Origin":          CONFIG.BASE_URL,
  };

  // ── 2a: POST → รับ JSON { filePath, fileName } ──
  console.log("→ POST " + exportUrl + " (รอ JSON path)...");
  let exportRes;
  try {
    exportRes = UrlFetchApp.fetch(exportUrl, {
      method:  "POST",
      headers: Object.assign({}, commonHeaders, {
        "Content-Type":    "application/x-www-form-urlencoded; charset=UTF-8",
        "Referer":         CONFIG.BASE_URL + "/main/" + refererPath,
        "X-Requested-With":"XMLHttpRequest",
      }),
      payload:            exportPayload,
      muteHttpExceptions: true,
      followRedirects:    true,
      deadline:           60,
    });
  } catch (e) {
    console.error({step: "fetchExcel POST export", url: exportUrl, errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
    return null;
  }

  const exportBody = exportRes.getContentText();
  console.log({step: "fetchExcel POST export", status: exportRes.getResponseCode()});

  // Parse JSON response
  let fileInfo;
  try {
    fileInfo = JSON.parse(exportBody);
  } catch (e) {
    console.error({step: "fetchExcel parse JSON", errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : '', bodyLength: exportBody.length, bodyStartsWith: exportBody.substring(0, 50)});
    return null;
  }

  if (!fileInfo.fileName && !fileInfo.filePath) {
    console.error({step: "fetchExcel", msg: "fileName/filePath missing in response", bodyLength: exportBody.length, bodyStartsWith: exportBody.substring(0, 50)});
    return null;
  }

  // ── 2b: GET ไฟล์จริง ──
  const fileName    = fileInfo.fileName;
  const filePath    = fileInfo.filePath;
  const downloadUrl = CONFIG.BASE_URL + "/main/generate_excel?download=1&file=" + encodeURIComponent(filePath);
  console.log("✅ ได้ fileName: " + fileName);
  console.log("→ GET: " + downloadUrl);

  Utilities.sleep(1500);

  let fileRes;
  try {
    fileRes = UrlFetchApp.fetch(downloadUrl, {
      method:  "GET",
      headers: Object.assign({}, commonHeaders, {
        "Referer": CONFIG.BASE_URL + "/main/" + (refererPath || "rp-export-osm-ncds"),
      }),
      muteHttpExceptions: true,
      followRedirects:    true,
      deadline:           60,
    });
  } catch (e) {
    console.error({step: "fetchExcel GET file", url: downloadUrl, errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
    return null;
  }

  const fileCode        = fileRes.getResponseCode();
  const fileContentType = (fileRes.getHeaders()["Content-Type"] || fileRes.getHeaders()["content-type"] || "").toLowerCase();
  console.log({step: "fetchExcel GET file", status: fileCode, contentType: fileContentType});

  if (fileCode !== 200) {
    console.error({step: "fetchExcel GET file", status: fileCode, bodyLength: fileRes.getContentText().length});
    return null;
  }
  if (fileContentType.includes("text/html")) {
    console.error({step: "fetchExcel GET file", msg: "Got HTML instead of Excel", bodyLength: fileRes.getContentText().length});
    return null;
  }

  console.log("✅ ได้ไฟล์ Excel: " + fileRes.getBlob().getBytes().length + " bytes");
  return fileRes.getBlob();
}

// ─────────────────────────────────────────────
//  Step 3: Parse Excel → เขียนลง Sheet
//  headerRows: optional — ถ้าไม่ส่ง จะ infer จาก sheetName (backward compat)
//              1 = row3 only, 2 = merge row3+row4 (e.g. ผลคัดกรอง 9 ด้าน)
//
// @param {Blob} blob — Excel binary จาก fetchExcel
// @param {string} sheetName — sheet ปลายทาง
// @param {number=} headerRows — optional จำนวน row ของ header
// @return {number} จำนวนแถวข้อมูลที่เขียน
// @throws {Error} ถ้า upload หรือ parse fail — caller ต้อง catch + log
// ─────────────────────────────────────────────
function parseAndStore(blob, sheetName, headerRows) {
  sheetName = sheetName || CONFIG.NCDS_SHEET_NAME;
  if (headerRows === undefined) {
    headerRows = sheetName === CONFIG.ELDERLY_OK_SHEET ? 2 : 1;
  }
  console.log("→ แปลง Excel → Google Sheets (" + sheetName + ", headerRows=" + headerRows + ")...");

  const token     = ScriptApp.getOAuthToken();
  const metadata  = JSON.stringify({
    name:     "converted_temp_" + sheetName,
    mimeType: "application/vnd.google-apps.spreadsheet",
  });
  const boundary  = "-------ncds_boundary";
  const body      = "--" + boundary + "\r\n" +
                    "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
                    metadata + "\r\n" +
                    "--" + boundary + "\r\n" +
                    "Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\r\n\r\n";

  // สร้าง multipart payload
  const bodyBytes  = Utilities.newBlob(body).getBytes();
  const fileBytes  = blob.getBytes();
  const endBytes   = Utilities.newBlob("\r\n--" + boundary + "--").getBytes();
  const fullPayload = bodyBytes.concat(fileBytes).concat(endBytes);

  let uploadRes;
  try {
    uploadRes = UrlFetchApp.fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart",
      {
        method:  "POST",
        headers: {
          "Authorization": "Bearer " + token,
          "Content-Type":  "multipart/related; boundary=" + boundary,
        },
        payload:            Utilities.newBlob(fullPayload).getBytes(),
        muteHttpExceptions: true,
      }
    );
  } catch (e) {
    throw new Error("Upload exception: " + e.message);
  }

  let uploadData;
  try {
    uploadData = JSON.parse(uploadRes.getContentText());
  } catch (e) {
    throw new Error("Upload response ไม่ใช่ JSON: " + uploadRes.getContentText().substring(0, 200));
  }
  if (!uploadData.id) {
    throw new Error("Upload ไม่สำเร็จ — ไม่ได้รับ file id. Response: "
                    + uploadRes.getContentText().substring(0, 200));
  }

  const convertedId = uploadData.id;
  console.log("   converted sheet id: " + convertedId);

  // อ่านข้อมูลจาก sheet ที่แปลงแล้ว
  const allValues = SpreadsheetApp.openById(convertedId)
                      .getSheets()[0]
                      .getDataRange()
                      .getValues();

  // headerRows: 1 = row3 only, 2 = merge row3+row4 (e.g. ผลการคัดกรอง 9 ด้าน)
  var header;
  var dataStart;
  if (headerRows === 2) {
    var h3 = allValues[2]; // row 3
    var h4 = allValues[3]; // row 4 (sub-header)
    header = h3.map(function(v, i) {
      var sub = h4[i];
      if (sub && sub !== v) return (v || "") + (v ? "_" : "") + sub;
      return v || "";
    });
    dataStart = 4; // data starts row 5 (index 4)
  } else {
    header = allValues[2]; // row 3
    dataStart = 3; // data starts row 4 (index 3, but skip empty row 4)
    // skip empty row 4 for elderly-wait format
    if (allValues[3] && allValues[3].every(function(v){ return !v; })) dataStart = 4;
  }
  const dataRows = allValues.slice(dataStart).filter(r => r[0] !== "" && r[0] !== null);
  console.log("   rows: " + dataRows.length);

  writeToSheet(SpreadsheetApp.getActiveSpreadsheet(), sheetName, header, dataRows);

  // ลบไฟล์ชั่วคราวด้วย file id (cleanup — ไม่ fatal ถ้า fail)
  try {
    UrlFetchApp.fetch("https://www.googleapis.com/drive/v3/files/" + convertedId, {
      method:  "DELETE",
      headers: { "Authorization": "Bearer " + token },
      muteHttpExceptions: true,
    });
    console.log("   ลบ temp sheet แล้ว (" + convertedId + ")");
  } catch (e) {
    console.warn("ลบ temp sheet ไม่สำเร็จ (" + convertedId + "): " + e.message);
  }

  return dataRows.length;
}

// ─────────────────────────────────────────────
//  Cookie Helpers
// ─────────────────────────────────────────────
function extractCookies(response) {
  const cookies = {};
  const headers = response.getAllHeaders();
  let setCookieValues = headers["Set-Cookie"] || headers["set-cookie"] || [];
  if (typeof setCookieValues === "string") setCookieValues = [setCookieValues];

  setCookieValues.forEach(str => {
    const nameVal = str.split(";")[0].trim();
    const eq      = nameVal.indexOf("=");
    if (eq > 0) {
      cookies[nameVal.substring(0, eq).trim()] = nameVal.substring(eq + 1).trim();
    }
  });
  return cookies;
}

function buildCookieHeader(obj) {
  return Object.entries(obj).map(([k, v]) => k + "=" + v).join("; ");
}

// ─────────────────────────────────────────────
//  Sheet / Meta Helpers
// ─────────────────────────────────────────────
function writeToSheet(ss, sheetName, header, dataRows) {
  try {
    var sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
    sheet.clearContents();
    if (header && header.length > 0) {
      sheet.getRange(1, 1, 1, header.length).setValues([header])
           .setFontWeight("bold").setBackground("#1a5276").setFontColor("#ffffff");
    }
    if (dataRows && dataRows.length > 0)
      sheet.getRange(2, 1, dataRows.length, header.length).setValues(dataRows);
    sheet.autoResizeColumns(1, header.length);
  } catch(e) {
    console.error({step: "writeToSheet", sheet: sheetName, errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
    throw e; // re-throw ให้ caller จัดการ
  }
}

function updateMetaStatus(metaKey, timestamp, statusText) {
  try {
  const ss   = SpreadsheetApp.getActiveSpreadsheet();
  const meta = ss.getSheetByName(CONFIG.META_SHEET) || ss.insertSheet(CONFIG.META_SHEET);

  // หา row ของ key นี้ หรือเพิ่ม row ใหม่
  function setMetaRow(key, value) {
    const data = meta.getDataRange().getDisplayValues();
    let rowIdx = -1;
    for (let i = 0; i < data.length; i++) {
      if (data[i][0] === key) { rowIdx = i + 1; break; }
    }
    if (rowIdx === -1) {
      meta.appendRow([key, value]);
    } else {
      meta.getRange(rowIdx, 2).setValue(value);
    }
  }

  setMetaRow(metaKey + "_lastStatus", statusText || "");
  setMetaRow(metaKey + "_lastRun",    Utilities.formatDate(new Date(), "Asia/Bangkok", "dd/MM/yyyy HH:mm:ss"));
  if (timestamp !== null) {
    // นำหน้าด้วย ' เพื่อบังคับ Sheets ให้เก็บเป็น text ไม่ auto-convert เป็น Date
    setMetaRow(metaKey + "_updatedAt", Utilities.formatDate(timestamp, "Asia/Bangkok", "dd/MM/yyyy HH:mm"));
  }

  } catch(e) {
    // log + re-throw เพื่อให้ caller รู้ว่า meta ไม่ถูกอัปเดต (→ status ใน dashboard อาจผิด)
    console.error({step: "updateMetaStatus", metaKey: metaKey, errorMessage: e.message, errorStack: e.stack ? e.stack.substring(0, 500) : ''});
    throw e;
  }
}
function getOrCreateFolder(name) {
  const f = DriveApp.getFoldersByName(name);
  return f.hasNext() ? f.next() : DriveApp.createFolder(name);
}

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

function getMetaValue(key) {
  var ss   = SpreadsheetApp.getActiveSpreadsheet();
  var meta = ss.getSheetByName(CONFIG.META_SHEET);
  if (!meta) return "-";
  var data = meta.getDataRange().getDisplayValues();
  for (var i = 0; i < data.length; i++) {
    if (data[i][0] === key) return (data[i][1] || "-").trim();
  }
  return "-";
}

// ─────────────────────────────────────────────
//  Module Registry — single source of truth
//  (ย้ายไป Modules.gs ใน Phase 2 refactor)
// ─────────────────────────────────────────────
const MODULE_REGISTRY = Object.freeze({
  NCDS: {
    key:        CONFIG.NCDS_META_KEY,
    url:        CONFIG.NCDS_EXPORT_URL,
    payload:    CONFIG.NCDS_EXPORT_PAYLOAD,
    referer:    "rp-export-osm-ncds",
    sheet:      CONFIG.NCDS_SHEET_NAME,
    headerRows: 1,
  },
  CARB: {
    key:        CONFIG.CARB_META_KEY,
    url:        CONFIG.CARB_EXPORT_URL,
    payload:    CONFIG.CARB_EXPORT_PAYLOAD,
    referer:    "rp-export-carb",
    sheet:      CONFIG.CARB_SHEET_NAME,
    headerRows: 1,
  },
  ELDERLY_WAIT: {
    key:        CONFIG.ELDERLY_WAIT_KEY,
    url:        CONFIG.ELDERLY_WAIT_URL,
    payload:    CONFIG.ELDERLY_WAIT_PAYLOAD,
    referer:    "rp_export_elderly",
    sheet:      CONFIG.ELDERLY_WAIT_SHEET,
    headerRows: 1,  // row3=header, row4=empty → data starts row5
  },
  ELDERLY_OK: {
    key:        CONFIG.ELDERLY_OK_KEY,
    url:        CONFIG.ELDERLY_OK_URL,
    payload:    CONFIG.ELDERLY_OK_PAYLOAD,
    referer:    "rp_export_elderly",
    sheet:      CONFIG.ELDERLY_OK_SHEET,
    headerRows: 2,  // row3+row4 = 2-row merged header (9 ด้าน)
  },
});

// Group aliases สำหรับ multi-module fetch
const MODULE_GROUPS = Object.freeze({
  NCDS:         Object.freeze(["NCDS"]),
  CARB:         Object.freeze(["CARB"]),
  ELDERLY_WAIT: Object.freeze(["ELDERLY_WAIT"]),
  ELDERLY_OK:   Object.freeze(["ELDERLY_OK"]),
  ELDERLY:      Object.freeze(["ELDERLY_WAIT", "ELDERLY_OK"]),
  ALL:          Object.freeze(["NCDS", "CARB", "ELDERLY_WAIT", "ELDERLY_OK"]),
});

/**
 * validateModuleRegistry() — runtime check ว่าทุก module entry มี required fields ครบ
 * เรียกครั้งเดียวตอน script load — fail fast ถ้า developer ลืม field
 *
 * @return {Array.<string>} empty array ถ้า valid, มี error messages ถ้า invalid
 */
function validateModuleRegistry() {
  const requiredFields = ['key', 'url', 'payload', 'referer', 'sheet', 'headerRows'];
  const errors = [];
  Object.keys(MODULE_REGISTRY).forEach(function(name) {
    const cfg = MODULE_REGISTRY[name];
    requiredFields.forEach(function(field) {
      if (cfg[field] === undefined || cfg[field] === null || cfg[field] === '') {
        errors.push("MODULE_REGISTRY." + name + "." + field + " missing");
      }
    });
  });
  return errors;
}

// Validate ตอน load — log warning ถ้ามีปัญหา (ไม่ throw เพราะทำให้ web app boot fail)
(function validateOnLoad() {
  const errs = validateModuleRegistry();
  if (errs.length > 0) {
    console.warn({step: "validateModuleRegistry", errors: errs});
  }
})();

/**
 * resolveModules(moduleKey) — แปลง moduleKey → array of module config
 *
 * @param {string} moduleKey — key ใน MODULE_GROUPS (NCDS | CARB | ELDERLY_WAIT | ELDERLY_OK | ELDERLY | ALL)
 * @return {Array.<Object>|null} array ของ module config หรือ null ถ้าไม่ valid
 * @throws {Error} ถ้า moduleKey valid ใน GROUPS แต่บาง key ไม่อยู่ใน REGISTRY (config mismatch)
 */
function resolveModules(moduleKey) {
  const keys = MODULE_GROUPS[moduleKey];
  if (!keys) return null;
  const modules = keys.map(function(k) {
    const cfg = MODULE_REGISTRY[k];
    if (!cfg) {
      throw new Error("CONFIG MISMATCH: '" + k + "' อยู่ใน MODULE_GROUPS['" + moduleKey +
                      "'] แต่ไม่อยู่ใน MODULE_REGISTRY");
    }
    return cfg;
  });
  return modules;
}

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