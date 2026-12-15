// ============================================================
//  ClientApi.gs — client-facing JSON endpoints
//  Called from React frontend via Entry.gs JSON API dispatch
//  - getBudgetYears: available & synced Thai fiscal years (cache 10 min)
//  - getNcdsJson / getCarbJson / getElderlyJson: multi-year dashboard data
//  - getTambons: scoped subdistrict list with newest-synced NCDS fallback
//  - getElderlyScreened: paginated screened records (cache 5 min)
//  - buildResponse: shared sheet→records serializer
//  - formatBirthYear: CE↔BE conversion (pure)
// ============================================================

// ─────────────────────────────────────────────
//  Client API — เรียกผ่าน google.script.run
// ─────────────────────────────────────────────

/**
 * aggregateScreened — pure helper: aggregate screened rows by tambon + dim.
 * Extracted from getElderlyJson (§4.3) for testability.
 *
 * @param {Array.<Array.<*>>} rows - Sheet data rows (already filtered, non-empty)
 * @param {Array.<string>} headers - Header row (used to build colIdx + scan dim columns)
 * @return {{tambons: Object.<string, {normal: number, risk: number}>,
 *           dimCounts: Object.<string, {total: number, risk: number}>,
 *           normalCount: number, riskCount: number}}
 */
function aggregateScreened(rows, headers) {
  const colIdx = {};
  headers.forEach(function(h, i) { if (h) colIdx[h] = i; });

  const tambons = {}, dimCounts = {};
  let normalCount = 0, riskCount = 0;

  rows.forEach(function(r) {
    const tambon  = r[colIdx['ตำบล']]   || '';
    const summary = r[colIdx['สรุปผล']] || '';
    if (summary === 'ปกติ')  normalCount++;
    if (summary === 'เสี่ยง') riskCount++;
    if (!tambons[tambon]) tambons[tambon] = { normal: 0, risk: 0 };
    if (summary === 'ปกติ')  tambons[tambon].normal++;
    if (summary === 'เสี่ยง') tambons[tambon].risk++;

    headers.forEach(function(h, ci) {
      if (!h) return;
      // Identify dim columns by header pattern, NOT by column index.
      // Previous code used `ci >= 10 && ci <= 18` which was off-by-one —
      // dimension 9 (at ci=19 in standard schema) was excluded → 0% bug.
      // Regex alone uniquely identifies dim columns regardless of position.
      const isDim = h === 'ผลการคัดกรอง_ด้านที่ 1' || /^ด้านที่\s*\d+$/.test(h);
      if (!isDim) return;
      if (!dimCounts[h]) dimCounts[h] = { total: 0, risk: 0 };
      if (r[ci] === 'ปกติ' || r[ci] === 'เสี่ยง') {
        dimCounts[h].total++;
        if (r[ci] === 'เสี่ยง') dimCounts[h].risk++;
      }
    });
  });

  return { tambons: tambons, dimCounts: dimCounts, normalCount: normalCount, riskCount: riskCount };
}

/**
 * getCachedBudgetYearsInfo_ — read fiscal year metadata with script-level cache
 * under `budgetYears_v<CACHE_VER>` (auto-orphaned when invalidateElderlyCache bumps CACHE_VER).
 *
 * @return {{currentBudgetYear: string, defaultBudgetYear: string, availableYears: Array.<string>, syncedYears: Array.<string>}}
 */
function getCachedBudgetYearsInfo_() {
  const cache = CacheService.getScriptCache();
  const cacheKey = 'budgetYears_v' + getCacheVer();
  const cached = cache.get(cacheKey);
  if (cached) {
    try { return JSON.parse(cached); } catch (e) { /* fall through */ }
  }
  const info = getBudgetYearsInfo();
  safeCachePut(cache, cacheKey, JSON.stringify(info), 600);
  return info;
}

/**
 * resolveDashboardBudgetYear_ — resolve optional budgetYear for dashboard endpoints.
 * Omitted (undefined / null / '') resolves cached defaultBudgetYear for backward compat.
 * Non-empty input is validated strictly via normalizeBudgetYear(); returns null if invalid.
 *
 * @param {*} budgetYear - Optional requested fiscal year
 * @return {string|null} Validated 4-digit Thai fiscal year, or null if malformed/out-of-range
 */
function resolveDashboardBudgetYear_(budgetYear) {
  if (budgetYear === undefined || budgetYear === null || budgetYear === '') {
    return getCachedBudgetYearsInfo_().defaultBudgetYear;
  }
  return normalizeBudgetYear(budgetYear);
}

/**
 * getBudgetYears(sessionToken) — return available & synced Thai fiscal years.
 * Requires STAFF role; cached 10 min under `budgetYears_v<CACHE_VER>`
 * (auto-orphaned when invalidateElderlyCache() bumps CACHE_VER).
 *
 * @param {string} sessionToken - Token from frontend
 * @return {{currentBudgetYear: string, defaultBudgetYear: string, availableYears: Array.<string>, syncedYears: Array.<string>}|{error: string}}
 */
function getBudgetYears(sessionToken) {
  const user = requireAuth(sessionToken, ROLES.STAFF);
  if (!user) return { error: 'unauthorized' };
  try {
    return getCachedBudgetYearsInfo_();
  } catch (e) {
    console.error({ step: 'getBudgetYears', error: e.message });
    return { error: e.message };
  }
}

/**
 * Returns NCDs (Non-Communicable Diseases) data for the dashboard.
 * Phase 3: requires STAFF role + filters rows by user's unit scope.
 * Multi-year: optional `budgetYear` (defaults to resolveDefaultBudgetYear()).
 *
 * @param {string} sessionToken - Token from frontend
 * @param {string|number} [budgetYear] - Optional 4-digit Thai fiscal year
 * @return {{budgetYear: string, updatedAt: string, lastStatus: string, total: number, records: Array.<Object>}|{error: string}}
 */
function getNcdsJson(sessionToken, budgetYear) {
  const user = requireAuth(sessionToken, ROLES.STAFF);
  if (!user) return { error: 'unauthorized' };
  const scope = getUserScope(user);
  // PDPA: non-SUPER_ADMIN gets name fields masked (server-side, in-transit protection)
  const opts = { maskNames: user.role !== ROLES.SUPER_ADMIN };
  try {
    const year = resolveDashboardBudgetYear_(budgetYear);
    if (!year) return { error: 'invalid budgetYear' };
    const sheetName = getSheetNameForYear(CONFIG.NCDS_SHEET_NAME, year);
    const metaKey   = getMetaKeyForYear(CONFIG.NCDS_META_KEY, year);
    const res = buildResponse(sheetName, metaKey, scope, opts);
    res.budgetYear = year;
    return res;
  } catch(e) { return { error: e.message }; }
}

/**
 * readNcdsTambonSource_ — internal helper for getTambons().
 * Returns {headers, tIdx, rows} if sheet exists and has at least one non-empty row with a 'ตำบล' column.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet|null} sheet
 * @return {{headers: Array.<*>, tIdx: number, rows: Array.<Array.<*>>}|null}
 */
function readNcdsTambonSource_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return null;
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const tIdx = headers.indexOf('ตำบล');
  if (tIdx === -1) return null;
  const rawRows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
  const rows = rawRows.filter(function(r) { return r[0] !== '' && r[0] !== null; });
  if (rows.length === 0) return null;
  return { headers: headers, tIdx: tIdx, rows: rows };
}

/**
 * getTambons(sessionToken, budgetYear) — return sorted unique list of subdistrict names.
 *
 * Lightweight endpoint for the global tambon dropdown. Reads from the year's NCDS_DATA
 * sheet, falling back to the newest synced NCDS_DATA sheet when the target year has no
 * NCDS data yet, still strictly filtered via filterByTambon().
 * Cached 10 min per version+year+scope+role (same PDPA isolation rules as other endpoints).
 *
 * @param {string} sessionToken
 * @param {string|number} [budgetYear] - Optional 4-digit Thai fiscal year
 * @return {{budgetYear?: string, tambons: Array.<string>}|{error: string, tambons?: Array.<string>}}
 */
function getTambons(sessionToken, budgetYear) {
  const user = requireAuth(sessionToken, ROLES.STAFF);
  if (!user) return { error: 'unauthorized' };
  try {
    const year = resolveDashboardBudgetYear_(budgetYear);
    if (!year) return { error: 'invalid budgetYear', tambons: [] };
    const scope = getUserScope(user);
    const scopeHash = hashScope(scope);
    const cacheKey = 'tambons_v' + getCacheVer() + '_' + year + '_' + scopeHash + '_' + user.role;
    const cache = CacheService.getScriptCache();
    const cached = cache.get(cacheKey);
    if (cached) {
      try { return JSON.parse(cached); } catch (e) { /* fall through */ }
    }
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const targetSheet = ss.getSheetByName(getSheetNameForYear(CONFIG.NCDS_SHEET_NAME, year));
    let source = readNcdsTambonSource_(targetSheet);
    if (!source) {
      // Fallback to newest synced NCDS_DATA sheet when target year has no NCDS data yet
      const syncedYears = getCachedBudgetYearsInfo_().syncedYears || [];
      for (let i = 0; i < syncedYears.length; i++) {
        if (syncedYears[i] === year) continue;
        const candidate = ss.getSheetByName(getSheetNameForYear(CONFIG.NCDS_SHEET_NAME, syncedYears[i]));
        source = readNcdsTambonSource_(candidate);
        if (source) break;
      }
    }
    if (!source) return { budgetYear: year, tambons: [] };
    // Apply unit scope once (O(n)) — not per-row, which would be O(n²)
    const rows = filterByTambon(source.rows, source.headers, scope);
    const seen = {};
    const tambons = [];
    rows.forEach(function(r) {
      const t = String(r[source.tIdx] == null ? '' : r[source.tIdx]).trim();
      if (t && !seen[t]) { seen[t] = true; tambons.push(t); }
    });
    tambons.sort();
    const result = { budgetYear: year, tambons: tambons };
    safeCachePut(cache, cacheKey, JSON.stringify(result), 600);
    return result;
  } catch (e) {
    console.error({ step: 'getTambons', error: e.message });
    return { error: e.message, tambons: [] };
  }
}

/**
 * Returns CARB (ชวนนับคาร์บ) data for the dashboard.
 * Phase 3: requires STAFF role + filters rows by user's unit scope.
 * Multi-year: optional `budgetYear` (defaults to resolveDefaultBudgetYear()).
 *
 * @param {string} sessionToken - Token from frontend
 * @param {string|number} [budgetYear] - Optional 4-digit Thai fiscal year
 * @return {{budgetYear: string, updatedAt: string, lastStatus: string, total: number, records: Array.<Object>}|{error: string}}
 */
function getCarbJson(sessionToken, budgetYear) {
  const user = requireAuth(sessionToken, ROLES.STAFF);
  if (!user) return { error: 'unauthorized' };
  const scope = getUserScope(user);
  const opts = { maskNames: user.role !== ROLES.SUPER_ADMIN };
  try {
    const year = resolveDashboardBudgetYear_(budgetYear);
    if (!year) return { error: 'invalid budgetYear' };
    const sheetName = getSheetNameForYear(CONFIG.CARB_SHEET_NAME, year);
    const metaKey   = getMetaKeyForYear(CONFIG.CARB_META_KEY, year);
    const res = buildResponse(sheetName, metaKey, scope, opts);
    res.budgetYear = year;
    return res;
  } catch(e) { return { error: e.message }; }
}
/**
 * getElderlyJson(sessionToken, tambon, budgetYear) — โหลด KPI + charts summary + wait records
 * (ไม่รวม screened records เพื่อลดขนาด payload)
 * Phase 3: requires STAFF role + filters by user's unit scope.
 * Phase E1: optional `tambon` filter — when set, BOTH wait + screened sections
 *   re-aggregate for that subdistrict only. `allTambons` (root level) is always
 *   returned unfiltered so the frontend dropdown stays populated.
 * Multi-year: optional `budgetYear` (defaults to resolveDefaultBudgetYear()).
 *
 * @param {string} sessionToken - Token from frontend
 * @param {string|string[]} [tambon] - Optional subdistrict filter (empty = all,
 *        string = single tambon, array = multi-select for comparison)
 * @param {string|number} [budgetYear] - Optional 4-digit Thai fiscal year
 */
function getElderlyJson(sessionToken, tambon, budgetYear) {
  const user = requireAuth(sessionToken, ROLES.STAFF);
  if (!user) return { error: 'unauthorized' };
  const scope = getUserScope(user);
  const scopeHash = hashScope(scope);
  // Normalize tambon param to array (accepts array, comma-separated string, single string)
  var tambonList;
  if (Array.isArray(tambon)) {
    tambonList = tambon.filter(function(t) { return t; });
  } else if (typeof tambon === 'string' && tambon) {
    tambonList = tambon.indexOf(',') !== -1 ? tambon.split(',').filter(function(t) { return t; }) : [tambon];
  } else {
    tambonList = [];
  }
  // PDPA: non-SUPER_ADMIN gets name fields masked in wait.records
  const opts = { maskNames: user.role !== ROLES.SUPER_ADMIN, tambonList: tambonList };

  try {
    const year = resolveDashboardBudgetYear_(budgetYear);
    if (!year) return { error: 'invalid budgetYear' };

    // Diagnostic: trace data-loss bugs (root cause of "ข้อมูลหาย" reports)
    console.log({
      step: "getElderlyJson auth",
      budgetYear: year,
      role: user.role,
      userTambon: user.tambon || '(none)',
      scopeSize: scope.length,
      scopeSample: scope.slice(0, 10),
      scopingMode: 'tambon',
    });
    // ตรวจ CacheService ก่อน — key รวม CACHE_VER + budgetYear + scopeHash + role + tambon
    // version ช่วยให้ invalidateElderlyCache ทำงานได้แม้มี scope-hashed keys หลายตัว
    // PDPA v5.4.3: key MUST include role to prevent cross-role cache collision.
    //   Bug scenario: SUPER_ADMIN with empty UNITS sheet (scope=[]) and UNIT_ADMIN
    //   with no unit_code (scope=[]) both produce hashScope='all' → shared cache
    //   → UNIT_ADMIN would receive SUPER_ADMIN's unmasked data. Critical PDPA leak.
    const cache = CacheService.getScriptCache();
    const cacheKey = 'elderlyJson_v' + getCacheVer() + '_' + year + '_' + scopeHash + '_' + user.role + '_' + (tambonList.length > 0 ? tambonList.slice().sort().join(',') : '');
    const cached = cache.get(cacheKey);
    if (cached) {
      console.log({step: "getElderlyJson", status: "cache HIT", key: cacheKey});
      return JSON.parse(cached);
    }
    console.log({step: "getElderlyJson", status: "cache MISS — reading Sheet", key: cacheKey});

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const meta = ss.getSheetByName(CONFIG.META_SHEET);
    const waitSheetName = getSheetNameForYear(CONFIG.ELDERLY_WAIT_SHEET, year);
    const waitMetaKey   = getMetaKeyForYear(CONFIG.ELDERLY_WAIT_KEY, year);
    const okSheetName   = getSheetNameForYear(CONFIG.ELDERLY_OK_SHEET, year);
    const okMetaKey     = getMetaKeyForYear(CONFIG.ELDERLY_OK_KEY, year);

    function getMetaTs(key) {
      if (!meta) return "-";
      const vals = meta.getDataRange().getDisplayValues();
      for (let i = 0; i < vals.length; i++) {
        if (vals[i][0] === key + "_updatedAt") return (vals[i][1] || "-").trim();
        if (vals[i][0] === key + "_lastStatus") continue;
      }
      return "-";
    }
    function getMetaStatus(key) {
      if (!meta) return "unknown";
      const vals = meta.getDataRange().getDisplayValues();
      for (let i = 0; i < vals.length; i++) {
        if (vals[i][0] === key + "_lastStatus") return (vals[i][1] || "unknown").trim();
      }
      return "unknown";
    }

    // ── Wait records — filtered by unit scope ──
    const waitResult = buildResponse(waitSheetName, waitMetaKey, scope, opts);

    // ── Screened: aggregate only (filtered by scope + tambon before aggregation) ──
    const screenSheet = ss.getSheetByName(okSheetName);
    let screenedResult;
    let allTambons = [];   // always full list (unfiltered) for dropdown
    if (!screenSheet || screenSheet.getLastRow() < 2) {
      screenedResult = { error: "ยังไม่มีข้อมูลผลการคัดกรอง", total: 0, updatedAt: "-", summary: null };
    } else {
      const lastRow = screenSheet.getLastRow();
      const headers = screenSheet.getRange(1, 1, 1, screenSheet.getLastColumn()).getValues()[0];
      const data    = screenSheet.getRange(2, 1, lastRow - 1, screenSheet.getLastColumn()).getValues();
      let rows      = data.filter(function(r) { return r[0] !== "" && r[0] !== null; });
      const beforeFilter = rows.length;
      // Phase 3: filter by user's unit scope before aggregation
      rows = filterByTambon(rows, headers, scope);

      // Phase E1: derive allTambons from UNFILTERED (scope-only) rows.
      // Done BEFORE applying the tambon filter so dropdown stays populated.
      const tIdx = headers.indexOf('ตำบล');
      if (tIdx !== -1) {
        const seen = {};
        rows.forEach(function(r) {
          const t = r[tIdx];
          if (t && !seen[t]) { seen[t] = true; allTambons.push(t); }
        });
        allTambons.sort();
      }

      // Phase E1: apply tambon filter BEFORE aggregation (multi-select OR logic)
      if (tambonList.length > 0 && tIdx !== -1) {
        rows = rows.filter(function(r) {
          return tambonList.indexOf(String(r[tIdx] == null ? '' : r[tIdx])) !== -1;
        });
      }

      // Diagnostic: log tambon distribution for tracing
      const tIdx2 = headers.indexOf('ตำบล');
      if (tIdx2 !== -1) {
        const sample = {};
        rows.slice(0, 200).forEach(function(r) {
          const t = String(r[tIdx2] == null ? '' : r[tIdx2]).trim();
          sample[t] = (sample[t] || 0) + 1;
        });
        console.log({
          step: "getElderlyJson screened filter",
          budgetYear: year,
          beforeFilter: beforeFilter,
          afterFilter: rows.length,
          tambonFilter: tambonList.length > 0 ? tambonList.join(',') : '(all)',
          sampleTambons: sample,
        });
      }

      // Pure aggregation logic extracted to aggregateScreened (§4.3) — testable
      const agg = aggregateScreened(rows, headers);
      const tambonArr = Object.keys(agg.tambons).sort().map(function(t) {
        return { name: t, normal: agg.tambons[t].normal, risk: agg.tambons[t].risk };
      });

      screenedResult = {
        total:      rows.length,
        updatedAt:  getMetaTs(okMetaKey),
        lastStatus: getMetaStatus(okMetaKey),
        summary: { normal: agg.normalCount, risk: agg.riskCount, tambons: tambonArr, dimCounts: agg.dimCounts },
      };
    }

    const result = {
      budgetYear: year,
      wait:       waitResult || { error: "ไม่มีข้อมูลรอคัดกรอง", records: [], total: 0, updatedAt: "-" },
      screened:   screenedResult,
      allTambons: allTambons,   // Phase E1: dropdown metadata (always unfiltered)
    };
    // cache 10 นาที — key รวม CACHE_VER + budgetYear + scopeHash + role
    safeCachePut(cache, cacheKey, JSON.stringify(result), 600);
    return result;
  } catch(e) {
    console.error(e);
    console.error({step: "getElderlyJson"});
    return { error: e.message };
  }
}

/**
 * hashScope — pure: deterministic short hash of a unit-code scope array.
 * Used in cache keys to namespace per-user data (Phase 3 §3.5).
 *
 * @param {Array.<string>} scope - Unit codes visible to user
 * @return {string} 8-char hex hash (or 'all' for empty/SUPER_ADMIN scope)
 */
function hashScope(scope) {
  if (!scope || scope.length === 0) return 'all';
  const sorted = scope.slice().sort().join(',');
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, sorted);
  return digest.slice(0, 4).map(function(b) {
    return ('0' + ((b + 256) % 256).toString(16)).slice(-2);
  }).join('');
}

/**
 * getElderlyScreened(page, tambon, result) — paginated screened records
 * page: 1-based, PAGE_SIZE=50
 */
/**
 * Converts a birthdate value to Buddhist Era (พ.ศ.) year string.
 * Auto-detects CE (ค.ศ.) and adds 543 if year < 2400.
 *
 * @param {Date|string|number} v - Date object, ISO string, dd-mm-yyyy, dd/mm/yyyy, or numeric
 * @return {string} 4-digit year as พ.ศ. (e.g. "2492")
 */
function formatBirthYear(v) {
  if (!v) return '';
  let y;
  if (v instanceof Date) {
    y = v.getFullYear();
    // ถ้า Sheets เก็บ CE 2492 (แปลง พ.ศ. ผิด) → ไม่บวก 543
    return (y < 2400 ? y + 543 : y).toString();
  }
  const s = String(v).trim();
  // ISO: "2492-11-30T..." หรือ "1949-11-30T..."
  const iso = s.match(/^(\d{4})-\d{2}-\d{2}/);
  if (iso) {
    y = parseInt(iso[1]);
    return (y < 2400 ? y + 543 : y).toString();
  }
  // dd-mm-yyyy หรือ dd/mm/yyyy
  const dmy = s.match(/^\d{1,2}[-\/]\d{1,2}[-\/](\d{4})$/);
  if (dmy) {
    y = parseInt(dmy[1]);
    return (y < 2400 ? y + 543 : y).toString();
  }
  return s;
}

/**
 * Returns paginated screened records for elderly dashboard table.
 * Phase 3: requires STAFF role + filters by user's unit scope.
 * Multi-year: optional `budgetYear` (defaults to resolveDefaultBudgetYear()).
 * Cache 5 min per (cacheVer, budgetYear, scopeHash, role, page, tambon, resultFilter) combo.
 *
 * @param {string} sessionToken - Token from frontend (FIRST arg — Phase 3)
 * @param {number} page - 1-based page number (PAGE_SIZE=50)
 * @param {string} [tambon] - Optional tambon filter (empty = all)
 * @param {string} [resultFilter] - Optional result filter ('ปกติ' | 'เสี่ยง' | empty = all)
 * @param {string|number} [budgetYear] - Optional 4-digit Thai fiscal year
 * @return {{budgetYear?: string, records: Array.<{prefix,name,birth,tambon,screener}>, total: number, page: number, pages: number, error?: string}}
 */
function getElderlyScreened(sessionToken, page, tambon, resultFilter, budgetYear) {
  const user = requireAuth(sessionToken, ROLES.STAFF);
  if (!user) return { error: 'unauthorized', records: [], total: 0, page: 1, pages: 0 };

  // PDPA: non-SUPER_ADMIN gets name + screener fields masked
  const maskNames = user.role !== ROLES.SUPER_ADMIN;

  try {
    const year = resolveDashboardBudgetYear_(budgetYear);
    if (!year) return { error: 'invalid budgetYear', records: [], total: 0, page: 1, pages: 0 };
    const PAGE_SIZE = 50;
    const scope     = getUserScope(user);
    const scopeHash = hashScope(scope);
    // PDPA v5.4.3 + multi-year: include CACHE_VER, budgetYear, scopeHash, and role in cache key
    const cacheKey = 'eScr_v' + getCacheVer() + '_' + year + '_' + scopeHash + '_' + user.role + '_' + (page||1) + '_' + (tambon||'') + '_' + (resultFilter||'');
    const sCache   = CacheService.getScriptCache();
    const hit      = sCache.get(cacheKey);
    if (hit) { console.log({step: "getElderlyScreened cache HIT", key: cacheKey}); return JSON.parse(hit); }

    const ss    = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(getSheetNameForYear(CONFIG.ELDERLY_OK_SHEET, year));
    if (!sheet || sheet.getLastRow() < 2)
      return { budgetYear: year, records: [], total: 0, page: 1, pages: 0 };

    // อ่าน header row เพื่อ map ชื่อ → index
    const lastCol = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    const colIdx  = {};
    headers.forEach(function(h, i) { if (h) colIdx[h] = i; });

    // ตรวจสอบ column ที่ต้องการมีอยู่
    const needCols = ['คำนำหน้า','ชื่อ-นามสกุล','วัน/เดือน/ปี(เกิด)','ตำบล','สรุปผล','ผู้คัดกรอง'];
    const missing  = needCols.filter(function(k){ return colIdx[k] === undefined; });
    if (missing.length > 0) {
      console.error({step: "getElderlyScreened", msg: "Missing columns",
                     missing: missing, available: Object.keys(colIdx)});
      return { error: "ไม่พบ column: " + missing.join(', '), records: [], total: 0, page: 1, pages: 0 };
    }

    // หา index จริง (0-based) แล้วอ่าน 1 ครั้ง spanning ช่วง col ที่ต้องการ
    // Tambon-based scoping: 'ตำบล' column is the scope filter (replaces unit_code)
    const iPrefix  = colIdx['คำนำหน้า'];
    const iFull    = colIdx['ชื่อ-นามสกุล'];
    const iBirth   = colIdx['วัน/เดือน/ปี(เกิด)'];
    const iTambon  = colIdx['ตำบล'];
    const iResult  = colIdx['สรุปผล'];
    const iScreener= colIdx['ผู้คัดกรอง'];

    const allNeeded  = [iPrefix, iFull, iBirth, iTambon, iResult, iScreener];
    const lastRow    = sheet.getLastRow();
    const numRows    = lastRow - 1;
    const startCol   = Math.min.apply(null, allNeeded);
    const endCol     = Math.max.apply(null, allNeeded);
    const spanCols   = endCol - startCol + 1;

    const raw = sheet.getRange(2, startCol + 1, numRows, spanCols).getValues();
    const iP = iPrefix   - startCol;
    const iF = iFull     - startCol;
    const iB = iBirth    - startCol;
    const iT = iTambon   - startCol;
    const iR = iResult   - startCol;
    const iS = iScreener - startCol;

    const names     = raw.map(function(r){ return r[iF]; });
    const prefixes  = raw.map(function(r){ return r[iP]; });
    const births    = raw.map(function(r){ return r[iB]; });
    const tambons   = raw.map(function(r){ return r[iT]; });
    const results   = raw.map(function(r){ return r[iR]; });
    const screeners = raw.map(function(r){ return r[iS]; });

    // filter — tambon param + result filter + tambon scope
    const indices = [];
    for (let i = 0; i < names.length; i++) {
      if (!names[i] && names[i] !== 0) continue;
      if (tambon       && String(tambons[i] ?? '').trim() !== tambon) continue;
      if (resultFilter && results[i] !== resultFilter) continue;
      // Tambon scope: if user has scoped tambons, only show rows in those tambons
      if (scope && scope.length > 0) {
        const rowTambon = String(tambons[i] == null ? '' : tambons[i]).trim();
        if (scope.indexOf(rowTambon) === -1) continue;
      }
      indices.push(i);
    }

    const total  = indices.length;
    const pages  = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const p      = Math.max(1, Math.min(page || 1, pages));
    const sliced = indices.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE);

    const records = sliced.map(function(i) {
      const rawName     = names[i]     || '';
      const rawScreener = screeners[i] || '';
      return {
        prefix:   prefixes[i]  || '',
        name:     maskNames ? maskName(rawName)     : rawName,
        birth:    formatBirthYear(births[i]),
        tambon:   tambons[i]   || '',
        screener: maskNames ? maskName(rawScreener) : rawScreener,
      };
    });

    const out = { budgetYear: year, records: records, total: total, page: p, pages: pages };
    safeCachePut(sCache, cacheKey, JSON.stringify(out), 300);
    return out;
  } catch(e) {
    console.error(e);
    console.error({step: "getElderlyScreened"});
    return { error: e.message, records: [], total: 0, page: 1, pages: 0 };
  }
}

/**
 * Builds a JSON response object from a sheet + META timestamps.
 * Tambon-based scoping: filters rows by user's visible tambons (filterByTambon).
 * Multi-tambon filter: optional tambonList for comparison view.
 * PDPA: maskNames option masks name fields for non-SUPER_ADMIN.
 *
 * @param {string} sheetName - Name of the data sheet
 * @param {string} metaKey   - META key prefix
 * @param {Array.<string>} [visibleTambons] - Tambon names user can see
 * @param {{maskNames?: boolean, tambonList?: Array.<string>}} [options]
 * @return {{updatedAt: string, lastStatus: string, total: number, records: Array.<Object>}}
 */
function buildResponse(sheetName, metaKey, visibleTambons, options) {
  const ss   = SpreadsheetApp.getActiveSpreadsheet();
  const ds   = ss.getSheetByName(sheetName);
  const meta = ss.getSheetByName(CONFIG.META_SHEET);

  if (!ds) return { error: "ยังไม่มีข้อมูล กรุณารัน fetchAll() ก่อน" };
  const lastRow = ds.getLastRow();
  if (lastRow < 2) return { error: "ข้อมูลในชีทว่างเปล่า" };

  const headers = ds.getRange(1, 1, 1, ds.getLastColumn()).getValues()[0];
  let   rows    = ds.getRange(2, 1, lastRow - 1, ds.getLastColumn()).getValues();
  rows = rows.filter(r => r[0] !== "" && r[0] !== null);
  const beforeFilter = rows.length;
  // Tambon-based scope filter
  rows = filterByTambon(rows, headers, visibleTambons);
  // Multi-tambon comparison filter (from global dropdown)
  if (options && options.tambonList && options.tambonList.length > 0) {
    const tIdx = headers.indexOf('ตำบล');
    if (tIdx !== -1) {
      rows = rows.filter(r => options.tambonList.indexOf(String(r[tIdx] == null ? '' : r[tIdx])) !== -1);
    }
  }

  // Diagnostic: log tambon distribution for tracing
  const tIdxDiag = headers.indexOf('ตำบล');
  if (tIdxDiag !== -1) {
    const sample = {};
    rows.slice(0, 200).forEach(function(r) {
      const t = String(r[tIdxDiag] == null ? '' : r[tIdxDiag]).trim();
      sample[t] = (sample[t] || 0) + 1;
    });
    console.log({
      step: "buildResponse filter",
      sheet: sheetName,
      beforeFilter: beforeFilter,
      afterFilter: rows.length,
      scopeSize: (visibleTambons || []).length,
      sampleTambons: sample,
    });
  }

  // PDPA: mask display-name fields if requested (non-SUPER_ADMIN).
  // Use EXACT match (Set.has) for known name columns — indexOf('ชื่อ') would be
  // too broad (could match 'ชื่อเล่น' nickname or future columns). Whitelist
  // approach = predictable + auditable.
  //
  // Note: 'คำนำหน้า' (นาย/นาง/นางสาว) intentionally NOT masked — gender indicator
  // alone doesn't identify a person, and masking it harms readability
  // ("นาย สม****" is clearer than "น** สม****").
  const maskNames = !!(options && options.maskNames);
  const NAME_HEADERS = new Set([
    'ชื่อ-นามสกุล',
    'ชื่อ',          // single first-name column (rare but valid)
    'ผู้คัดกรอง',
    'อสม.รับผิดชอบ',
  ]);
  const nameColIdxs = maskNames
    ? headers.reduce(function(acc, h, i) {
        if (typeof h === 'string' && NAME_HEADERS.has(h)) acc.push(i);
        return acc;
      }, [])
    : [];

  const records = rows.map(r => {
    const o = {};
    headers.forEach((h, i) => {
      // Apply mask to identified name columns; pass-through otherwise
      if (nameColIdxs.indexOf(i) !== -1) {
        o[h] = maskName(r[i]);
      } else {
        o[h] = r[i];
      }
    });
    return o;
  });

  let updatedAt = "-", lastStatus = "unknown";
  if (meta) {
    meta.getDataRange().getDisplayValues().forEach(row => {
      if (row[0] === metaKey + "_updatedAt")  updatedAt  = (row[1] || "-").trim();
      if (row[0] === metaKey + "_lastStatus") lastStatus = row[1] || "unknown";
    });
  }
  return { updatedAt, lastStatus, total: records.length, records };
}
