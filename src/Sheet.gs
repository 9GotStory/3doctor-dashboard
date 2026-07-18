// ============================================================
//  Sheet.gs — spreadsheet / META helpers
//  - writeToSheet: clear + write header (bold/blue) + data rows
//  - updateMetaStatus: set _lastStatus / _lastRun / _updatedAt in META sheet
//  - getMetaValue: read single value from META sheet
//  - getLastUpdated: read _updatedAt timestamp from META
// ============================================================

// ─────────────────────────────────────────────
//  Sheet / Meta Helpers
// ─────────────────────────────────────────────

/**
 * Writes header + data rows to a sheet (creates if missing).
 * Clears existing contents, applies bold/white-on-blue styling to header row.
 *
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss - Target spreadsheet
 * @param {string} sheetName - Sheet name (created via insertSheet if missing)
 * @param {Array.<string>} header - Header row values
 * @param {Array.<Array.<*>>} dataRows - 2D array of data values
 * @throws {Error} Re-throws any error after logging — caller should handle
 */
function writeToSheet(ss, sheetName, header, dataRows) {
  try {
    const sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
    sheet.clearContents();
    if (header && header.length > 0) {
      sheet.getRange(1, 1, 1, header.length).setValues([header])
           .setFontWeight("bold").setBackground("#1a5276").setFontColor("#ffffff");
    }
    if (dataRows && dataRows.length > 0)
      sheet.getRange(2, 1, dataRows.length, header.length).setValues(dataRows);
    sheet.autoResizeColumns(1, header.length);
  } catch(e) {
    console.error(e);
    console.error({step: "writeToSheet", sheet: sheetName});
    throw e; // re-throw ให้ caller จัดการ
  }
}

/**
 * Updates META sheet with status, lastRun, and optional updatedAt.
 * Creates META sheet if missing. Idempotent — overwrites existing rows by key.
 *
 * @param {string} metaKey - Key prefix (e.g. "NCDS" — writes NCDS_lastStatus, NCDS_lastRun, NCDS_updatedAt)
 * @param {Date|null} timestamp - Timestamp for _updatedAt (null = skip _updatedAt update)
 * @param {string} statusText - Status text (e.g. "✅ สำเร็จ — 100 แถว")
 * @throws {Error} Re-throws after logging — caller knows META wasn't updated
 */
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
    console.error(e);
    console.error({step: "updateMetaStatus", metaKey: metaKey});
    throw e;
  }
}

/**
 * Reads a single value from the META sheet by key.
 *
 * @param {string} key - Row key to look up (e.g. "NCDS_updatedAt")
 * @return {string} Value string, or "-" if META sheet / key not found
 */
function getMetaValue(key) {
  const ss   = SpreadsheetApp.getActiveSpreadsheet();
  const meta = ss.getSheetByName(CONFIG.META_SHEET);
  if (!meta) return "-";
  const data = meta.getDataRange().getDisplayValues();
  for (let i = 0; i < data.length; i++) {
    if (data[i][0] === key) return (data[i][1] || "-").trim();
  }
  return "-";
}

/**
 * Reads the _updatedAt timestamp for a module from META.
 *
 * @param {string} metaKey - Module key prefix (e.g. "NCDS")
 * @return {string} Timestamp string, or "-" if not found
 */
function getLastUpdated(metaKey) {
  const ss   = SpreadsheetApp.getActiveSpreadsheet();
  const meta = ss.getSheetByName(CONFIG.META_SHEET);
  if (!meta) return "-";
  const data = meta.getDataRange().getDisplayValues();
  for (let i = 0; i < data.length; i++) {
    if (data[i][0] === metaKey + "_updatedAt") return (data[i][1] || "-");
  }
  return "-";
}
