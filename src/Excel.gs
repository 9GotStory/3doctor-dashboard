// ============================================================
//  Excel.gs — Excel fetch + CodeIgniter 4 CSRF refresh/rotation + parse pipeline
//  - extractCsrfFromRefreshBody: parse CSRF token from /main/csrf/refresh response
//  - appendCsrfToPayload: inject/replace csrf_test_name in form payload
//  - refreshCsrfToken: GET /main/csrf/refresh + rotate cookies
//  - fetchExcel: refresh CSRF → POST → JSON {filePath,fileName} → GET binary blob
//  - parseAndStore: upload blob to Drive as Sheets → read values → writeToSheet → cleanup temp
// ============================================================

// ─────────────────────────────────────────────
//  CodeIgniter 4 CSRF Helpers (pure)
// ─────────────────────────────────────────────

/**
 * extractCsrfFromRefreshBody(body) — extracts a CSRF token from `/main/csrf/refresh`
 * JSON response (or bare token string), rejecting HTML error pages and empty inputs.
 *
 * @param {string|Object|null} body - Response body from GET /main/csrf/refresh
 * @return {string} Extracted CSRF token, or "" if unavailable
 */
function extractCsrfFromRefreshBody(body) {
  if (body === null || body === undefined) return '';
  let parsed = null;
  if (typeof body === 'object') {
    parsed = body;
  } else {
    const text = String(body).trim();
    if (!text) return '';
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      if (/^[a-fA-F0-9_-]{16,128}$/.test(text)) {
        return text;
      }
      return '';
    }
  }
  if (typeof parsed === 'string') {
    const s = parsed.trim();
    return /^[a-fA-F0-9_-]{16,128}$/.test(s) ? s : '';
  }
  if (!parsed || typeof parsed !== 'object') return '';

  const objectsToCheck = [parsed];
  if (parsed.data && typeof parsed.data === 'object') {
    objectsToCheck.push(parsed.data);
  }
  const keys = [
    CONFIG.CSRF_FIELD_NAME,
    'csrf_hash',
    'csrfHash',
    'csrf_token',
    'csrfToken',
    'token',
    'hash',
    'csrf',
    'value',
  ];
  for (let oi = 0; oi < objectsToCheck.length; oi++) {
    const obj = objectsToCheck[oi];
    for (let ki = 0; ki < keys.length; ki++) {
      const val = obj[keys[ki]];
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
    }
  }
  return '';
}

/**
 * appendCsrfToPayload(payload, csrfToken, fieldName) — injects or replaces a CSRF
 * form field in a URL-encoded POST payload.
 *
 * @param {string} payload - URL-encoded form payload
 * @param {string} csrfToken - CSRF token value
 * @param {string} [fieldName] - Field name (defaults to CONFIG.CSRF_FIELD_NAME)
 * @return {string} Updated URL-encoded form payload
 */
function appendCsrfToPayload(payload, csrfToken, fieldName) {
  const base = payload ? String(payload) : '';
  const token = (csrfToken !== null && csrfToken !== undefined) ? String(csrfToken).trim() : '';
  if (!token) return base;

  const name = (fieldName && String(fieldName).trim())
    ? String(fieldName).trim()
    : CONFIG.CSRF_FIELD_NAME;
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const encodedPair = encodeURIComponent(name) + '=' + encodeURIComponent(token);
  const re = new RegExp('(^|&)' + escapedName + '=[^&]*');
  if (re.test(base)) {
    return base.replace(re, '$1' + encodedPair);
  }
  return (base ? base + '&' : '') + encodedPair;
}

/**
 * refreshCsrfToken(session, refererPath, logFn) — calls GET /main/csrf/refresh,
 * rotates Set-Cookie headers into `session`, and returns the latest CSRF token.
 *
 * @param {Object} session - Session object from doLogin()
 * @param {string} [refererPath] - Referer path under /main/
 * @param {function(string): void} [logFn] - Optional UI log callback (receives PII-masked diagnostics)
 * @return {string} Latest CSRF token (from response body or rotated csrf_cookie_name), or ""
 */
function refreshCsrfToken(session, refererPath, logFn) {
  const emit = typeof logFn === 'function' ? logFn : null;
  const fallback = (session && (session.csrfCookie || (session.allCookies && session.allCookies[CONFIG.CSRF_COOKIE_NAME]))) || '';

  let res;
  try {
    res = UrlFetchApp.fetch(CONFIG.CSRF_REFRESH_URL, {
      method: "GET",
      headers: {
        "Cookie":           buildCookieHeader(session && session.allCookies ? session.allCookies : {}),
        "User-Agent":       "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept":           "application/json, text/javascript, */*; q=0.01",
        "Accept-Language":  "th-TH,th;q=0.9",
        "X-Requested-With": "XMLHttpRequest",
        "Referer":          CONFIG.BASE_URL + "/main/" + (refererPath || "rp-export-osm-ncds"),
        "Origin":           CONFIG.BASE_URL,
      },
      muteHttpExceptions: true,
      followRedirects:    true,
      deadline:           30,
    });
  } catch (e) {
    const safeErr = maskPII(e && e.message ? e.message : String(e));
    console.warn({step: "refreshCsrfToken", error: safeErr});
    if (emit) emit("⚠️ CSRF refresh exception: " + safeErr);
    return fallback;
  }

  updateSessionCookies(session, res);
  const status = res.getResponseCode();
  const body   = res.getContentText() || "";
  const bodyToken = extractCsrfFromRefreshBody(body);
  const rotatedCookie = (session && (session.csrfCookie || (session.allCookies && session.allCookies[CONFIG.CSRF_COOKIE_NAME]))) || '';
  const token = bodyToken || rotatedCookie || fallback;

  if (status !== 200) {
    const safeSnippet = maskPII(body.substring(0, 1000)).substring(0, 150);
    console.warn({step: "refreshCsrfToken", status: status, snippet: safeSnippet});
    if (emit) emit("⚠️ CSRF refresh HTTP " + status + (safeSnippet ? ": " + safeSnippet : ""));
  } else if (!token) {
    const safeSnippet = maskPII(body.substring(0, 1000)).substring(0, 150);
    console.warn({step: "refreshCsrfToken", msg: "CSRF token empty after refresh", snippet: safeSnippet});
    if (emit) emit("⚠️ ไม่พบ CSRF token จาก /main/csrf/refresh");
  }

  return token;
}

// ─────────────────────────────────────────────
//  Step 2: Fetch Excel (refresh CSRF → POST→JSON → GET file)
// ─────────────────────────────────────────────

/**
 * Fetches an Excel file via the 3doctor export API (CodeIgniter 4).
 * 3-step process: GET /main/csrf/refresh → POST (with csrf_test_name) → JSON {filePath, fileName},
 * then GET binary blob, rotating Set-Cookie headers after every response.
 *
 * @param {Object} session        - Session object from doLogin() {ciSession, csrfCookie, allCookies}
 * @param {string} exportUrl      - Export API endpoint URL
 * @param {string} exportPayload  - URL-encoded form payload for POST
 * @param {string} refererPath    - Referer path component (e.g. "rp-export-osm-ncds")
 * @param {function(string): void} [logFn] - Optional UI log callback (receives PII-masked diagnostics)
 * @return {GoogleAppsScript.Base.Blob|null} Excel blob, or null if any step fails
 */
function fetchExcel(session, exportUrl, exportPayload, refererPath, logFn) {
  const emit = typeof logFn === 'function' ? logFn : null;
  const baseHeaders = {
    "User-Agent":      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept-Language": "th-TH,th;q=0.9",
    "Origin":          CONFIG.BASE_URL,
  };

  // ── 2.0: Refresh CSRF token + rotate cookies before POST ──
  const csrfToken = refreshCsrfToken(session, refererPath, emit);
  const postPayload = appendCsrfToPayload(exportPayload, csrfToken, CONFIG.CSRF_FIELD_NAME);

  // ── 2a: POST → รับ JSON { filePath, fileName } ──
  console.log("→ POST " + exportUrl + " (รอ JSON path)...");
  let exportRes;
  try {
    exportRes = UrlFetchApp.fetch(exportUrl, {
      method:  "POST",
      headers: Object.assign({}, baseHeaders, {
        "Cookie":           buildCookieHeader(session.allCookies),
        "Content-Type":     "application/x-www-form-urlencoded; charset=UTF-8",
        "Referer":          CONFIG.BASE_URL + "/main/" + refererPath,
        "X-Requested-With": "XMLHttpRequest",
      }),
      payload:            postPayload,
      muteHttpExceptions: true,
      followRedirects:    true,
      deadline:           60,
    });
  } catch (e) {
    const safeErr = maskPII(e && e.message ? e.message : String(e));
    console.error({step: "fetchExcel POST export", url: exportUrl, error: safeErr});
    if (emit) emit("❌ Export POST exception: " + safeErr);
    return null;
  }

  // Rotate Set-Cookie headers immediately after POST
  updateSessionCookies(session, exportRes);

  const exportCode = exportRes.getResponseCode();
  const exportBody = exportRes.getContentText() || "";
  console.log({step: "fetchExcel POST export", status: exportCode});

  if (exportCode !== 200) {
    const safeSnippet = maskPII(exportBody.substring(0, 1000)).substring(0, 200);
    console.error({step: "fetchExcel POST export", status: exportCode, bodyLength: exportBody.length, snippet: safeSnippet});
    if (emit) emit("❌ Export POST HTTP " + exportCode + (safeSnippet ? ": " + safeSnippet : ""));
    return null;
  }

  // Parse JSON response
  let fileInfo;
  try {
    fileInfo = JSON.parse(exportBody);
  } catch (e) {
    const safeSnippet = maskPII(exportBody.substring(0, 1000)).substring(0, 150);
    console.error({step: "fetchExcel parse JSON", bodyLength: exportBody.length, snippet: safeSnippet});
    if (emit) emit("❌ Export response ไม่ใช่ JSON: " + safeSnippet);
    return null;
  }

  if (!fileInfo || (!fileInfo.fileName && !fileInfo.filePath)) {
    const safeSnippet = maskPII(exportBody.substring(0, 1000)).substring(0, 150);
    console.error({step: "fetchExcel", msg: "fileName/filePath missing in response", bodyLength: exportBody.length, snippet: safeSnippet});
    if (emit) emit("❌ Export response ไม่มี filePath: " + safeSnippet);
    return null;
  }

  // ── 2b: GET ไฟล์จริง (ใช้ Cookie ที่ rotate ล่าสุดหลัง POST) ──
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
      headers: Object.assign({}, baseHeaders, {
        "Cookie":  buildCookieHeader(session.allCookies),
        "Referer": CONFIG.BASE_URL + "/main/" + (refererPath || "rp-export-osm-ncds"),
      }),
      muteHttpExceptions: true,
      followRedirects:    true,
      deadline:           60,
    });
  } catch (e) {
    const safeErr = maskPII(e && e.message ? e.message : String(e));
    console.error({step: "fetchExcel GET file", url: downloadUrl, error: safeErr});
    if (emit) emit("❌ ดาวน์โหลดไฟล์ exception: " + safeErr);
    return null;
  }

  // Rotate Set-Cookie headers immediately after GET
  updateSessionCookies(session, fileRes);

  const fileCode        = fileRes.getResponseCode();
  const fileHeaders     = fileRes.getHeaders();
  const fileContentType = (fileHeaders["Content-Type"] || fileHeaders["content-type"] || "").toLowerCase();
  console.log({step: "fetchExcel GET file", status: fileCode, contentType: fileContentType});

  if (fileCode !== 200) {
    const fileBody = fileRes.getContentText() || "";
    const safeSnippet = maskPII(fileBody.substring(0, 1000)).substring(0, 150);
    console.error({step: "fetchExcel GET file", status: fileCode, bodyLength: fileBody.length, snippet: safeSnippet});
    if (emit) emit("❌ ดาวน์โหลดไฟล์ HTTP " + fileCode + (safeSnippet ? ": " + safeSnippet : ""));
    return null;
  }
  if (fileContentType.includes("text/html")) {
    const fileBody = fileRes.getContentText() || "";
    const safeSnippet = maskPII(fileBody.substring(0, 1000)).substring(0, 150);
    console.error({step: "fetchExcel GET file", msg: "Got HTML instead of Excel", bodyLength: fileBody.length, snippet: safeSnippet});
    if (emit) emit("❌ ได้หน้า HTML แทนไฟล์ Excel: " + safeSnippet);
    return null;
  }

  console.log("✅ ได้ไฟล์ Excel: " + fileRes.getBlob().getBytes().length + " bytes");
  return fileRes.getBlob();
}

/**
 * Parses an Excel blob and writes its contents to a Google Sheet.
 *
 * Tambon-based scoping (v5.5+): writes data directly without unit_code injection.
 * The 'ตำบล' column in the data is used for scoping via filterByTambon.
 *
 * @param {GoogleAppsScript.Base.Blob} blob - Excel binary from fetchExcel
 * @param {string} [sheetName] - Target sheet name
 * @param {number} [headerRows] - 1 or 2 (merged header rows)
 * @return {number} Count of data rows written
 */
function parseAndStore(blob, sheetName, headerRows) {
  sheetName = sheetName || CONFIG.NCDS_SHEET_NAME;
  if (headerRows === undefined) {
    headerRows = (sheetName === CONFIG.ELDERLY_OK_SHEET || sheetName.indexOf(CONFIG.ELDERLY_OK_SHEET + "_") === 0) ? 2 : 1;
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
  let header;
  let dataStart;
  if (headerRows === 2) {
    const h3 = allValues[2]; // row 3
    const h4 = allValues[3]; // row 4 (sub-header)
    header = h3.map(function(v, i) {
      const sub = h4[i];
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

  // Tambon-based scoping: data is written directly — no unit_code injection needed.
  // The 'ตำบล' column is native to 3doctor export data. filterByTambon reads it
  // directly for access scoping. This eliminates ~40 lines of Phase 5 mapping
  // code (screenerUnitMap, nameToCode, UNKNOWN fallback).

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
