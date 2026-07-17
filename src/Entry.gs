// ============================================================
//  Entry.gs — Phase 2 step 2.2 (extracted from code.gs)
//  Web app entry point: serves HTML dashboard or sync console
// ============================================================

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
