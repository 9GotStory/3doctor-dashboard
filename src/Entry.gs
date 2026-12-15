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
      'getBudgetYears', 'getTambons',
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
      case 'startOAuth':
        result = { url: getOAuthUrl() };
        break;
      case 'exchangeCode':
        // Cloudflare frontend calls this after OAuth redirect-back
        result = exchangeOAuthCode(body.code, body.state);
        break;
      case 'getMe':
        result = getMe(token);
        break;
      case 'logout':
        destroySession(token);
        result = { ok: true };
        break;

      // ── Dashboard data endpoints ──
      case 'getBudgetYears':
        result = getBudgetYears(token);
        break;
      case 'getNcdsJson':
        result = getNcdsJson(token, body.budgetYear);
        break;
      case 'getTambons':
        result = getTambons(token, body.budgetYear);
        break;
      case 'getCarbJson':
        result = getCarbJson(token, body.budgetYear);
        break;
      case 'getElderlyJson':
        result = getElderlyJson(token, body.tambon || '', body.budgetYear);
        break;
      case 'getElderlyScreened':
        result = getElderlyScreened(
          token,
          parseInt(body.page || '1', 10),
          body.tambon || '',
          body.resultFilter || '',
          body.budgetYear
        );
        break;

      // ── Sync console endpoints ──
      case 'getSyncStatus':
        result = getSyncStatus(token, body.budgetYear);
        break;
      case 'runFetch':
        result = runFetch(token, body.moduleKey, body.budgetYear);
        break;

      // ── Warmup / Keepalive ──
      // ไม่ต้องตรวจ auth — ใช้เพื่อ “pre-warm” GAS container ก่อน user กด login
      // ลด cold start (GAS เย็นหลัง ~5 min idle → cold start ~20-30s)
      case 'ping':
        result = { ok: true, ts: Date.now() };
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
 * handleOAuthRedirectBack — OAuth callback (server-side flow).
 *
 * Cloudflare frontend navigates user to Google OAuth URL → user picks
 * account → Google redirects here with ?code=...&state=... → we exchange
 * code for token + email → create session → redirect user back to
 * Cloudflare frontend with ?token=SESSION_TOKEN.
 *
 * The redirect to Cloudflare avoids GIS credential caching entirely —
 * every OAuth flow issues a fresh token.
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
    return redirectToFrontend('?token=' + encodeURIComponent(result.sessionToken));
  }
  console.warn({step: 'handleOAuthRedirectBack', error: result.error});
  return redirectToFrontend('?oauth_error=' + encodeURIComponent(result.error || 'unknown'));
}

/**
 * redirectToFrontend — return minimal HTML page that auto-navigates to
 * the Cloudflare-hosted frontend with the session token in URL.
 *
 * Uses BOTH meta-refresh (fallback) and window.location.href (preferred)
 * for cross-browser compatibility. On Cloudflare (no iframe), this works
 * cleanly without sandbox restrictions.
 */
function redirectToFrontend(query) {
  const url = FRONTEND_URL + (query || '');
  const isError = query && query.indexOf('oauth_error=') !== -1;
  const title = isError ? '⚠️ เข้าสู่ระบบไม่สำเร็จ' : '✅ กำลังเข้าสู่ระบบ...';
  const subtitle = isError
    ? 'เกิดข้อผิดพลาดระหว่าง OAuth flow'
    : 'กรุณารอสักครู่ — กำลังเปลี่ยนเส้นทางไป Dashboard';
  const html = '<!DOCTYPE html><html><head>' +
    '<meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
    '<meta http-equiv="refresh" content="0;url=' + url + '">' +
    '<title>' + title + '</title>' +
    '<style>' +
    'body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;' +
    'margin:0;padding:40px 20px;text-align:center;background:#f5f5f5;color:#333;min-height:100vh;display:flex;align-items:center;justify-content:center}' +
    '.box{max-width:420px;background:white;padding:40px 32px;border-radius:16px;box-shadow:0 8px 24px rgba(0,0,0,0.08)}' +
    'h2{margin:0 0 12px;color:' + (isError ? '#dc2626' : '#0d5c63') + ';font-size:20px}' +
    'p{color:#666;margin:0;font-size:14px;line-height:1.5}' +
    '</style></head><body>' +
    '<div class="box">' +
    '<h2>' + title + '</h2>' +
    '<p>' + subtitle + '</p>' +
    '<p style="margin-top:12px"><a href="' + url + '" style="color:#0d5c63">คลิกที่นี่ถ้าไม่ถูกเปลี่ยนเส้นทางอัตโนมัติ</a></p>' +
    '</div>' +
    '<script>window.location.href = "' + url + '";</script>' +
    '</body></html>';
  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * redirectToApp — legacy redirect to Apps Script /exec (kept for backward compat).
 * New OAuth flow uses redirectToFrontend instead.
 */
function redirectToApp(query) {
  const url = OAUTH_REDIRECT_URI + (query || '');
  const html = '<!DOCTYPE html><html><head>' +
    '<meta http-equiv="refresh" content="0;url=' + url + '">' +
    '<script>window.location.href = "' + url + '";</script>' +
    '</head><body></body></html>';
  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// ─────────────────────────────────────────────
//  Auth helpers (used by API endpoints)
// ─────────────────────────────────────────────

/**
 * getMe — returns current session user info given a session token.
 *
 * @param {string} sessionToken
 * @return {{authorized: boolean, email?: string, role?: string, tambon?: string}}
 */
function getMe(sessionToken) {
  const user = getSessionUser(sessionToken);
  if (!user) return { authorized: false };
  return {
    authorized: true,
    email:      user.email,
    role:       user.role,
    tambon:     user.tambon || '',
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
