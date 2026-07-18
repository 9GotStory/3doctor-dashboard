// ============================================================
//  Entry.gs — Phase 2 step 2.2 (extracted from code.gs)
//  Web app entry point: serves HTML dashboard or sync console
// ============================================================

// ─────────────────────────────────────────────
//  doGet — serve HTML Dashboard
// ─────────────────────────────────────────────
function doGet(e) {
  const page  = (e && e.parameter && e.parameter.page) ? e.parameter.page : 'index';
  const file  = (page === 'sync') ? 'sync' : 'index';
  const title = (page === 'sync') ? 'Sync Console — สสอ.สอง' : 'Dashboard อสม. — สสอ.สอง';
  return HtmlService.createHtmlOutputFromFile(file)
    .setTitle(title)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}
