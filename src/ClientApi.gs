// ============================================================
//  ClientApi.gs — Phase 2 step 2.7 (extracted from code.gs)
//  Client-facing JSON endpoints (called from index.html via google.script.run)
//  - getNcdsJson / getCarbJson / getElderlyJson: dashboard data
//  - getElderlyScreened: paginated screened records (cache 5 min)
//  - buildResponse: shared sheet→records serializer
//  - formatBirthYear: CE↔BE conversion (pure)
//  - maskName: PII masking for names (⚠️ dead code — Phase 3 candidate)
// ============================================================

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
// ⚠️ DEAD CODE — Phase 3 removal candidate (0 callers found in pre-flight)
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
