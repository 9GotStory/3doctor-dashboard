
/**
 * populateUserTambons - read NCDS_DATA, build unit_code -> tambon mapping,
 * write tambon DIRECTLY to USERS sheet (not via UNITS).
 *
 * Why USERS (not UNITS): direct = 1 hop (user.tambon -> filterByTambon).
 * UNITS middleman = 2 hops (user.unit_code -> UNITS.tambon -> filterByTambon).
 * Simpler, fewer dependencies, faster auth checks.
 *
 * Also fills UNITS.tambon as side effect (for metadata/debugging).
 *
 * Idempotent — skips users that already have tambon. Safe to re-run.
 *
 * @return {{usersUpdated: number, unitsUpdated: number, missing: number}}
 */
function populateUserTambons() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ncdsSheet = ss.getSheetByName(CONFIG.NCDS_SHEET_NAME);
  var userSheet = ss.getSheetByName(USER_SHEET);
  if (!ncdsSheet || !userSheet) {
    console.error('NCDS_DATA or USERS sheet not found');
    return { error: 'sheet not found' };
  }

  // 1. Build unit_code -> tambon mapping from NCDS_DATA records
  var ncdsData = ncdsSheet.getDataRange().getValues();
  var ncdsHeaders = ncdsData[0];
  var nUnitCode = ncdsHeaders.indexOf(UNIT_CODE_COL);
  var nTambon = ncdsHeaders.indexOf('ตำบล');
  if (nUnitCode === -1 || nTambon === -1) {
    console.error('NCDS_DATA missing unit_code or tambon column');
    return { error: 'NCDS_DATA missing columns' };
  }

  var codeToTambon = {};
  for (var i = 1; i < ncdsData.length; i++) {
    var code = String(ncdsData[i][nUnitCode] || '').trim();
    var tambon = String(ncdsData[i][nTambon] || '').trim();
    if (code && tambon && !codeToTambon[code]) {
      codeToTambon[code] = tambon;
    }
  }
  console.log('Built unit_code -> tambon mapping: ' + Object.keys(codeToTambon).length + ' entries');

  // 2. Add 'tambon' column to USERS if missing
  var userData = userSheet.getDataRange().getDisplayValues();
  var headers = userData[0];
  var tambonCol = headers.indexOf('tambon');
  if (tambonCol === -1) {
    tambonCol = headers.length;
    userSheet.getRange(1, tambonCol + 1).setValue('tambon').setFontWeight('bold');
    headers.push('tambon');
    console.log('Added tambon column to USERS at position ' + (tambonCol + 1));
  }
  var unitCodeCol = headers.indexOf('unit_code');

  // 3. Populate USERS.tambon from unit_code lookup
  var usersUpdated = 0, skipped = 0, missing = 0;
  for (var j = 1; j < userData.length; j++) {
    var existing = String(userData[j][tambonCol] || '').trim();
    if (existing) { skipped++; continue; }

    var uCode = unitCodeCol !== -1 ? String(userData[j][unitCodeCol] || '').trim() : '';
    var tambon = codeToTambon[uCode];
    if (tambon) {
      userSheet.getRange(j + 1, tambonCol + 1).setValue(tambon);
      console.log('  User ' + userData[j][0] + ': unit_code=' + uCode + ' -> tambon=' + tambon);
      usersUpdated++;
    } else {
      console.warn('  User ' + userData[j][0] + ': no tambon for unit_code=' + uCode + ' (SUPER_ADMIN or not in NCDS)');
      missing++;
    }
  }

  // 4. Side effect: also fill UNITS.tambon (metadata)
  var unitSheet = ss.getSheetByName(UNIT_SHEET);
  var unitsUpdated = 0;
  if (unitSheet && unitSheet.getLastRow() > 1) {
    var unitData = unitSheet.getDataRange().getDisplayValues();
    var unitHeaders = unitData[0];
    var uCodeIdx = unitHeaders.indexOf('code');
    var uTambonIdx = unitHeaders.indexOf('tambon');
    if (uCodeIdx !== -1 && uTambonIdx !== -1) {
      for (var k = 1; k < unitData.length; k++) {
        var existingT = String(unitData[k][uTambonIdx] || '').trim();
        if (existingT) continue;
        var unitCode = String(unitData[k][uCodeIdx] || '').trim();
        var t = codeToTambon[unitCode];
        if (t) {
          unitSheet.getRange(k + 1, uTambonIdx + 1).setValue(t);
          unitsUpdated++;
        }
      }
    }
  }

  console.log('=== populateUserTambons done: ' + usersUpdated + ' users, ' + unitsUpdated + ' units, ' + skipped + ' skipped, ' + missing + ' missing ===');
  return { usersUpdated: usersUpdated, unitsUpdated: unitsUpdated, skipped: skipped, missing: missing };
}
