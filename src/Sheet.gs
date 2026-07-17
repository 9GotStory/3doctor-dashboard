// ============================================================
//  Sheet.gs — Phase 2 step 2.4 (extracted from code.gs)
//  Spreadsheet / META helpers
//  - writeToSheet: clear + write header (bold/blue) + data rows
//  - updateMetaStatus: set _lastStatus / _lastRun / _updatedAt in META sheet
//  - getMetaValue: read single value from META sheet
//  - getLastUpdated: read _updatedAt timestamp from META
//  - getOrCreateFolder: Drive helper (⚠️ dead code — Phase 3 removal candidate)
// ============================================================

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
