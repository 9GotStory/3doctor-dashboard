// ============================================================
//  Sheet.gs — spreadsheet / META helpers
//  - writeToSheet: clear + write header (bold/blue) + data rows
//  - updateMetaStatus: set _lastStatus / _lastRun / _updatedAt in META sheet
//  - getMetaValue: read single value from META sheet
//  - getLastUpdated: read _updatedAt timestamp from META
//  - getBudgetYearsInfo: discover synced & available Thai fiscal years
//  - resolveDefaultBudgetYear: choose smart default fiscal year for dashboard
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
    if (dataRows && dataRows.length > 0) {
      // Tambon-based scoping: no unit_code injection → column A is regular data.
      // Old Phase 5 code forced text format for unit_code leading zeros — no longer needed.
      sheet.getRange(2, 1, dataRows.length, header.length).setValues(dataRows);
    }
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

// ─────────────────────────────────────────────
//  Multi-Year Fiscal Year Discovery
// ─────────────────────────────────────────────

/**
 * getBudgetYearsInfo(now) — discover all synced and available Thai fiscal years
 * across legacy data sheets, `<SHEET>_<YEAR>` partitioned sheets, and `META`.
 * Retains every fiscal year with data; never auto-deletes historical years.
 *
 * @param {Date|string|number} [now] - Optional reference instant for currentBudgetYear
 * @return {{currentBudgetYear: string, defaultBudgetYear: string, availableYears: Array.<string>, syncedYears: Array.<string>}}
 */
function getBudgetYearsInfo(now) {
  const currentBudgetYear = getCurrentBudgetYear(now);
  const syncedSet = {};
  const availableSet = {};
  availableSet[currentBudgetYear] = true;

  const baseDataSheets = [
    CONFIG.NCDS_SHEET_NAME,
    CONFIG.CARB_SHEET_NAME,
    CONFIG.ELDERLY_WAIT_SHEET,
    CONFIG.ELDERLY_OK_SHEET,
  ];
  const baseMetaKeys = [
    CONFIG.NCDS_META_KEY,
    CONFIG.CARB_META_KEY,
    CONFIG.ELDERLY_WAIT_KEY,
    CONFIG.ELDERLY_OK_KEY,
  ];
  const suffixedSheetRe = new RegExp('^(' + baseDataSheets.join('|') + ')_(\\d{4})$');
  const legacyMetaRe    = new RegExp('^(' + baseMetaKeys.join('|') + ')_(updatedAt|lastStatus|lastRun)$');
  const suffixedMetaRe  = new RegExp('^(' + baseMetaKeys.join('|') + ')_(\\d{4})_(updatedAt|lastStatus|lastRun)$');

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) {
    // 1. Discover from legacy & suffixed data sheets
    const sheets = ss.getSheets() || [];
    sheets.forEach(function(sheet) {
      const name = sheet.getName();
      const hasData = sheet.getLastRow() >= 2;
      if (baseDataSheets.indexOf(name) !== -1) {
        if (hasData) {
          syncedSet[CONFIG.LEGACY_BUDGET_YEAR] = true;
          availableSet[CONFIG.LEGACY_BUDGET_YEAR] = true;
        }
        return;
      }
      const sm = name.match(suffixedSheetRe);
      if (sm) {
        const y = normalizeBudgetYear(sm[2]);
        if (y) {
          availableSet[y] = true;
          if (hasData) syncedSet[y] = true;
        }
      }
    });

    // 2. Discover from META sheet entries
    const meta = ss.getSheetByName(CONFIG.META_SHEET);
    if (meta && meta.getLastRow() >= 1) {
      const data = meta.getDataRange().getDisplayValues();
      for (let i = 0; i < data.length; i++) {
        const key = String(data[i][0] || '').trim();
        const val = String(data[i][1] || '').trim();
        if (!key || !val || val === '-') continue;

        const lm = key.match(legacyMetaRe);
        if (lm) {
          const suffix = lm[2];
          availableSet[CONFIG.LEGACY_BUDGET_YEAR] = true;
          if (suffix === 'updatedAt' || (suffix === 'lastStatus' && val.indexOf('✅') === 0)) {
            syncedSet[CONFIG.LEGACY_BUDGET_YEAR] = true;
          }
          continue;
        }

        const ym = key.match(suffixedMetaRe);
        if (ym) {
          const y = normalizeBudgetYear(ym[2]);
          const suffix = ym[3];
          if (y) {
            availableSet[y] = true;
            if (suffix === 'updatedAt' || (suffix === 'lastStatus' && val.indexOf('✅') === 0)) {
              syncedSet[y] = true;
            }
          }
        }
      }
    }
  }

  const sortDesc = function(a, b) { return parseInt(b, 10) - parseInt(a, 10); };
  const syncedYears    = Object.keys(syncedSet).sort(sortDesc);
  const availableYears = Object.keys(availableSet).sort(sortDesc);

  const defaultBudgetYear = syncedYears.indexOf(currentBudgetYear) !== -1
    ? currentBudgetYear
    : (syncedYears.length > 0 ? syncedYears[0] : currentBudgetYear);

  return {
    currentBudgetYear: currentBudgetYear,
    defaultBudgetYear: defaultBudgetYear,
    availableYears:    availableYears,
    syncedYears:       syncedYears,
  };
}

/**
 * resolveDefaultBudgetYear(now) — returns the smart default fiscal year for dashboards.
 * Prefers currentBudgetYear once synced; otherwise falls back to the newest synced year
 * (keeping legacy 2569 data visible after Oct-1 rollover until 2570 syncs).
 *
 * @param {Date|string|number} [now] - Optional reference instant
 * @return {string} 4-digit Thai fiscal year
 */
function resolveDefaultBudgetYear(now) {
  return getBudgetYearsInfo(now).defaultBudgetYear;
}

// ─────────────────────────────────────────────
//  User / Unit / Audit helpers (Phase 1 — Foundation)
//  Backs UserAuth.gs. Not wired to endpoints yet.
// ─────────────────────────────────────────────

/**
 * readUsers — read all rows from USERS sheet.
 *
 * Expected columns: email | unit_code | role | active | added_at | notes
 * Returns empty array if sheet doesn't exist or has no data.
 *
 * @return {Array.<{email: string, unit_code: string, role: string, active: boolean}>}
 */
function readUsers() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(USER_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  // getDisplayValues() preserves leading zeros + text formatting.
  // Header-aware read: maps by column NAME, not fixed index — robust to
  // column order changes (e.g. tambon column added at any position).
  const data = sheet.getDataRange().getDisplayValues();
  const headers = data[0];
  var colIdx = {};
  headers.forEach(function(h, i) { colIdx[String(h).trim().toLowerCase()] = i; });
  var at = function(row, name) { var i = colIdx[name]; return i !== undefined ? row[i] : ''; };

  return data.slice(1).filter(function(r) { return r[0]; }).map(function(r) {
    return {
      email:     normalizeEmail(String(at(r, 'email') || '')),
      unit_code: String(at(r, 'unit_code') || '').trim(),  // kept for backward compat
      tambon:    String(at(r, 'tambon') || '').trim(),     // tambon-based scoping (v5.5+)
      role:      String(at(r, 'role') || '').trim(),
      active:    parseBool(at(r, 'active'), true),
    };
  });
}

/**
 * readUnits — read all active rows from UNITS sheet.
 *
 * Expected columns: code | name | tambon | active
 * Filters out inactive rows (active=false). Returns empty array if sheet
 * doesn't exist or has no data.
 *
 * @return {Array.<{code: string, name: string, tambon: string}>}
 */
function readUnits() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(UNIT_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  // Phase 5: getDisplayValues() preserves leading zeros (e.g. "00588") when UNITS
  // sheet column A has a custom number format like "00000". getValues() would
  // return 588 as a bare number, losing the leading zero before code mapping.
  const data = sheet.getDataRange().getDisplayValues();
  const rows = data.slice(1).filter(function(r) {
    return r[0] && parseBool(r[3], true);
  });
  return rows.map(function(r) {
    return {
      code:   String(r[0] || '').trim(),
      name:   String(r[1] || '').trim(),
      tambon: String(r[2] || '').trim(),
    };
  });
}

/**
 * appendAudit — append a row to AUDIT_LOG sheet (creates sheet if missing).
 *
 * Failure-tolerant: logs error to Stackdriver but never throws — audit failure
 * must not break the calling flow.
 *
 * @param {string} email - Acting user's email
 * @param {string} scope - Acting user's tambon (or 'ALL' for SUPER_ADMIN)
 * @param {string} action - One of: RUN_FETCH | VIEW_DASHBOARD | LOGIN_DENIED | USER_EDIT
 * @param {string} details - Free text (moduleKey, count, error msg, etc.)
 */
function appendAudit(email, scope, action, details) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(AUDIT_SHEET);
    if (!sheet) {
      sheet = ss.insertSheet(AUDIT_SHEET);
      sheet.appendRow(['timestamp', 'email', 'scope', 'action', 'details']);
      sheet.getRange(1, 1, 1, 5)
           .setFontWeight('bold').setBackground('#1a5276').setFontColor('#ffffff');
    }
    const nextRow = sheet.getLastRow() + 1;
    sheet.getRange(nextRow, 1, 1, 5).setValues([[
      Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss'),
      email || '',
      scope || '',
      action || '',
      details || '',
    ]]);
  } catch (e) {
    console.error({step: 'appendAudit', error: e.message});
  }
}

/**
 * parseBool — robust boolean parsing for Sheet cell values.
 *
 * Sheets stores TRUE/FALSE as native booleans, but admin-typed values may be
 * strings ('true', 'false', 'yes', 'no', '1', '0'). Empty/undefined returns
 * the default (so blank `active` cells default to true for backward compat).
 *
 * @param {*} v - Cell value (boolean | string | number | null)
 * @param {boolean} defaultVal - Default when v is empty/undefined/unrecognized
 * @return {boolean}
 */
function parseBool(v, defaultVal) {
  if (v === undefined || v === null || v === '') return !!defaultVal;
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  if (s === 'true'  || s === '1' || s === 'yes' || s === 'y') return true;
  if (s === 'false' || s === '0' || s === 'no'  || s === 'n') return false;
  return !!defaultVal;
}
