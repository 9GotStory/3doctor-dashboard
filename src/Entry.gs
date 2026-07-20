// ============================================================
//  Entry.gs — Apps Script web app entry + API dispatch (v5.2.0+)
//
//  Architecture (since v5.2.0):
//    - Frontend hosted on Cloudflare Pages (https://3doctor-dashboard.pages.dev)
//    - Apps Script serves as JSON API backend (this file)
//    - GIS auth runs on Cloudflare domain (no iframe issue)
//    - This doGet/doPost dispatch ?action=... requests to handlers
//
//  Legacy OAuth callback (?code=...) retained for backward compat.
// ============================================================

// ─────────────────────────────────────────────
//  Request dispatch
// ─────────────────────────────────────────────

/** doGet — handle GET requests (read operations). */
function doGet(e) {
  return handleRequest(e);
}

/** doPost — handle POST requests (writes + actions with body payloads). */
function doPost(e) {
  return handleRequest(e);
}

/**
 * handleRequest — central dispatcher.
 *
 * Routes based on request shape:
 *   1. GET ?action=...              → API mode (action in query params)
 *   2. POST with JSON body          → API mode (action in body — frontend pattern)
 *   3. GET ?code=...                → legacy OAuth callback (HTML redirect page)
 *   4. default                      → API info page (no auth required)
 *
 * IMPORTANT: Apps Script's `e.parameter` only contains QUERY params for POST
 * requests — JSON body params are NOT auto-parsed into `e.parameter`. They
 * live in `e.postData.contents` as a raw JSON string. So we must check
 * `e.postData` separately to detect POST-based API calls.
 */
function handleRequest(e) {
  const p = (e && e.parameter) || {};

  // GET with ?action=... → API mode
  if (p.action) {
    return handleApiRequest(e);
  }

  // POST with body → API mode (handleApiRequest will parse JSON body)
  if (e && e.postData && e.postData.contents) {
    return handleApiRequest(e);
  }

  // Legacy OAuth callback (?code=...&state=...)
  if (p.code) {
    return handleOAuthRedirectBack(p.code, p.state);
  }
  if (p.error) {
    return redirectToApp('?oauth_error=' + encodeURIComponent(p.error));
  }

  // Default — API info (safe to expose, no secrets)
  return jsonOut({
    name:      '3Doctor API',
    version:   '5.2.0',
    endpoints: [
      'verifyGoogleToken', 'getMe', 'logout',
      'getNcdsJson', 'getCarbJson', 'getElderlyJson', 'getElderlyScreened',
      'getSyncStatus', 'runFetch',
    ],
    usage: 'GET ?action=NAME&token=TOKEN  OR  POST with JSON body {action, token, ...}',
  });
}

/**
 * handleApiRequest — parse request, dispatch to handler, return JSON.
 *
 * Accepts either:
 *   - GET with query params (?action=X&token=Y&...)
 *   - POST with JSON body { action: X, token: Y, ... }
 *
 * GET is preferred for read operations (no preflight). POST with
 * Content-Type: text/plain avoids CORS preflight for writes.
 */
function handleApiRequest(e) {
  try {
    const isPost = !!(e.postData && e.postData.contents);
    let action, token, body;

    if (isPost) {
      try {
        body = JSON.parse(e.postData.contents);
      } catch (parseErr) {
        return jsonOut({ error: 'invalid JSON body: ' + parseErr.message });
      }
      action = body.action;
      token = body.token;
    } else {
      action = e.parameter.action;
      token = e.parameter.token;
      body = e.parameter;
    }

    if (!action) {
      return jsonOut({ error: 'missing action parameter' });
    }

    let result;
    switch (action) {
      // ── Auth endpoints ──
      case 'verifyGoogleToken':
        result = verifyGoogleToken(body.idToken);
        break;
      case 'getMe':
        result = getMe(token);
        break;
      case 'logout':
        destroySession(token);
        result = { ok: true };
        break;

      // ── Dashboard data endpoints ──
      case 'getNcdsJson':
        result = getNcdsJson(token);
        break;
      case 'getCarbJson':
        result = getCarbJson(token);
        break;
      case 'getElderlyJson':
        result = getElderlyJson(token);
        break;
      case 'getElderlyScreened':
        result = getElderlyScreened(
          token,
          parseInt(body.page || '1', 10),
          body.tambon || '',
          body.resultFilter || ''
        );
        break;

      // ── Sync console endpoints ──
      case 'getSyncStatus':
        result = getSyncStatus(token);
        break;
      case 'runFetch':
        result = runFetch(token, body.moduleKey);
        break;

      default:
        result = { error: 'unknown action: ' + action };
    }
    return jsonOut(result);
  } catch (err) {
    console.error({ step: 'handleApiRequest', error: err.message, stack: err.stack });
    return jsonOut({ error: err.message });
  }
}

/**
 * jsonOut — wrap object as ContentService JSON response.
 * Apps Script auto-adds `Access-Control-Allow-Origin: *` for cross-origin reads.
 */
function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ─────────────────────────────────────────────
//  OAuth callback handlers (legacy, kept for backward compat)
// ─────────────────────────────────────────────

/**
 * handleOAuthRedirectBack — legacy OAuth callback (server-side flow).
 * Retained for backward compat if anyone uses /exec?code=... directly.
 */
function handleOAuthRedirectBack(code, state) {
  let result;
  try {
    result = handleOAuthCallback(code, state);
  } catch (e) {
    console.error({step: 'handleOAuthRedirectBack', error: e.message, stack: e.stack});
    result = { success: false, error: 'server error: ' + e.message };
  }
  if (result.success) {
    return redirectToApp('?token=' + encodeURIComponent(result.sessionToken));
  }
  console.warn({step: 'handleOAuthRedirectBack', error: result.error});
  return redirectToApp('?oauth_error=' + encodeURIComponent(result.error || 'unknown'));
}

/**
 * redirectToApp — return minimal HTML page with clickable link.
 * Used by legacy OAuth flow only — API mode returns JSON directly.
 */
function redirectToApp(query) {
  const url = OAUTH_REDIRECT_URI + (query || '');
  const isError = query && query.indexOf('oauth_error=') !== -1;
  const title = isError ? '⚠️ เข้าสู่ระบบไม่สำเร็จ' : '✅ การยืนยันตัวตนเสร็จสมบูรณ์';
  const subtitle = isError
    ? 'เกิดข้อผิดพลาดระหว่าง OAuth flow'
    : 'คลิกปุ่มด้านล่างเพื่อเข้าสู่ Dashboard';
  const btnText = isError ? '← กลับไปลงชื่อเข้าใช้' : 'เข้าสู่ Dashboard →';
  const html = '<!DOCTYPE html><html><head>' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
    '<style>' +
    'body{font-family:sans-serif;padding:40px 20px;text-align:center;color:#333;background:#f5f5f5;min-height:100vh;display:flex;align-items:center;justify-content:center}' +
    '.box{max-width:480px;width:100%;background:white;padding:48px 32px;border-radius:16px;box-shadow:0 8px 24px rgba(0,0,0,0.08)}' +
    'h2{margin:0 0 14px;color:' + (isError ? '#dc2626' : '#0d5c63') + ';font-size:22px;line-height:1.3}' +
    'p.lead{color:#555;margin:0 0 32px;line-height:1.6;font-size:15px}' +
    'a.btn{display:inline-block;padding:18px 40px;background:' + (isError ? '#6b7280' : '#0d5c63') +
    ';color:white;text-decoration:none;border-radius:10px;font-size:16px;font-weight:600;transition:transform .15s,background .2s;' +
    'box-shadow:0 4px 12px rgba(13,92,99,0.25);cursor:pointer;border:none}' +
    'a.btn:hover{background:' + (isError ? '#4b5563' : '#093f44') + ';transform:translateY(-1px)}' +
    '</style></head><body>' +
    '<div class="box">' +
    '<h2>' + title + '</h2>' +
    '<p class="lead">' + subtitle + '</p>' +
    '<a href="' + url + '" target="_top" rel="noopener" class="btn">' + btnText + '</a>' +
    '</div>' +
    '</body></html>';
  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// ─────────────────────────────────────────────
//  Auth helpers (used by API endpoints)
// ─────────────────────────────────────────────

/**
 * getMe — returns current session user info given a session token.
 *
 * @param {string} sessionToken
 * @return {{authorized: boolean, email?: string, role?: string, unit_code?: string}}
 */
function getMe(sessionToken) {
  const user = getSessionUser(sessionToken);
  if (!user) return { authorized: false };
  return {
    authorized: true,
    email:      user.email,
    role:       user.role,
    unit_code:  user.unit_code,
  };
}

/**
 * logout — server-side session invalidation.
 * Idempotent — safe to call with empty/invalid token.
 *
 * @param {string} sessionToken
 */
function logout(sessionToken) {
  destroySession(sessionToken);
  return { ok: true };
}

/**
 * startOAuth — legacy entry point for server-side OAuth (kept for backward compat).
 * Frontend on Cloudflare uses GIS instead — no need to call this.
 */
function startOAuth() {
  return getOAuthUrl();
}
