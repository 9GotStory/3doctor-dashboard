// ============================================================
//  Excel.gs — Phase 2 step 2.5 (extracted from code.gs)
//  Excel fetch + parse pipeline
//  - fetchExcel: 2-step (POST → JSON {filePath,fileName} → GET binary blob)
//  - parseAndStore: upload blob to Drive as Sheets → read values → writeToSheet → cleanup temp
// ============================================================

// ─────────────────────────────────────────────
//  Step 2: Fetch Excel (2-step: POST→JSON → GET file)
// ─────────────────────────────────────────────

/**
 * Fetches an Excel file via the 3doctor export API.
 * 2-step process: POST → JSON {filePath, fileName}, then GET binary blob.
 *
 * @param {Object} session        - Session object from doLogin() {ciSession, csrfCookie, allCookies}
 * @param {string} exportUrl      - Export API endpoint URL
 * @param {string} exportPayload  - URL-encoded form payload for POST
 * @param {string} refererPath    - Referer path component (e.g. "rp-export-osm-ncds")
 * @return {GoogleAppsScript.Base.Blob|null} Excel blob, or null if any step fails
 */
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
    console.error(e);
    console.error({step: "fetchExcel POST export", url: exportUrl});
    return null;
  }

  const exportBody = exportRes.getContentText();
  console.log({step: "fetchExcel POST export", status: exportRes.getResponseCode()});

  // Parse JSON response
  let fileInfo;
  try {
    fileInfo = JSON.parse(exportBody);
  } catch (e) {
    console.error(e);
    console.error({step: "fetchExcel parse JSON", bodyLength: exportBody.length, bodyStartsWith: exportBody.substring(0, 50)});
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
    console.error(e);
    console.error({step: "fetchExcel GET file", url: downloadUrl});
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
  // code (screenerUnitMap, nameToCode, UNKNOWN fallback, normalizeName).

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
