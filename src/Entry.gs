// ============================================================
//  Entry.gs — Web app entry point: serves HTML dashboard or sync console
//  Phase 2 (Option D — server-side OAuth callback): doGet also handles the
//  OAuth redirect-back from Google (?code=...&state=...) by exchanging the
//  code server-side and redirecting to /exec?token=SESSION_TOKEN.
// ============================================================

// ─────────────────────────────────────────────
//  doGet — serve HTML Dashboard, or handle OAuth callback
// ─────────────────────────────────────────────
function doGet(e) {
  const p = (e && e.parameter) || {};

  // ── OAuth callback from Google ──
  // Google redirects here after user grants permission. URL contains
  // ?code=AUTH_CODE&state=CSRF_STATE (or ?error=... if user denied).
  if (p.code) {
    return handleOAuthRedirectBack(p.code, p.state);
  }
  if (p.error) {
    return redirectToApp('?oauth_error=' + encodeURIComponent(p.error));
  }

  // ── Normal page serve ──
  const page  = (p.page === 'sync') ? 'sync' : 'index';
  const title = (page === 'sync') ? 'Sync Console — สสอ.สอง' : 'Dashboard อสม. — สสอ.สอง';
  const tpl = HtmlService.createTemplateFromFile(page);
  tpl.oauthClientId    = OAUTH_CLIENT_ID;
  // Inject URL params from /exec?token=... or /exec?oauth_error=... into the
  // template — iframe's `window.location.search` does NOT see parent URL, so
  // frontend JS cannot read these via URLSearchParams. Server-side injection
  // is the only reliable way (or async google.script.url.getLocation).
  tpl.initialToken     = p.token || '';
  tpl.initialOAuthError = p.oauth_error || '';
  // Inject app base URL for client-side navigation between pages (e.g., to
  // ?page=sync). iframe's window.location is googleusercontent.com, so we
  // cannot derive /exec URL client-side.
  tpl.appBaseUrl       = OAUTH_REDIRECT_URI;
  return tpl.evaluate()
    .setTitle(title)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/**
 * handleOAuthRedirectBack — exchange code, create session, redirect to app.
 *
 * Wraps `handleOAuthCallback` in defensive try/catch — even if inner functions
 * throw unexpectedly (transient UrlFetchApp errors, etc.), the user sees a
 * graceful error page instead of a 500 from doGet.
 *
 * @param {string} code - OAuth authorization code
 * @param {string} state - CSRF state token
 * @return {HtmlOutput} HTML page with clickable redirect link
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
 * redirectToApp — return a minimal HTML page with a clickable link.
 *
 * Apps Script HTML Service runs in a sandboxed iframe that:
 *   1. Allows top-navigation ONLY with user gesture (click) — auto-redirect
 *      via `window.top.location.href` or `<meta refresh>` is blocked.
 *   2. The iframe itself is at `googleusercontent.com` — cannot load
 *      `/exec` pages because they have `X-Frame-Options: sameorigin`.
 *
 * Solution: render a prominent "Continue" link with `target="_top"`. The
 * user's click IS a user gesture, so sandbox allows top navigation, and
 * `target="_top"` escapes the iframe entirely.
 *
 * @param {string} query - Query string starting with ? (e.g., '?token=abc')
 * @return {HtmlOutput}
 */
function redirectToApp(query) {
  const url = OAUTH_REDIRECT_URI + (query || '');
  const isError = query && query.indexOf('oauth_error=') !== -1;
  const title = isError ? '⚠️ เข้าสู่ระบบไม่สำเร็จ' : '✅ การยืนยันตัวตนเสร็จสมบูรณ์';
  const subtitle = isError
    ? 'เกิดข้อผิดพลาดระหว่าง OAuth flow — คลิกปุ่มด้านล่างเพื่อกลับไปที่หน้าลงชื่อเข้าใช้'
    : 'คลิกปุ่มด้านล่างเพื่อเข้าสู่ Dashboard';
  const btnText = isError ? '← กลับไปลงชื่อเข้าใช้' : 'เข้าสู่ Dashboard →';
  const html = '<!DOCTYPE html><html><head>' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
    '<style>' +
    '*{box-sizing:border-box;margin:0;padding:0}' +
    'body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
    'padding:40px 20px;text-align:center;color:#333;background:#f5f5f5;min-height:100vh;display:flex;align-items:center;justify-content:center}' +
    '.box{max-width:480px;width:100%;background:white;padding:48px 32px;border-radius:16px;box-shadow:0 8px 24px rgba(0,0,0,0.08)}' +
    'h2{margin:0 0 14px;color:' + (isError ? '#dc2626' : '#0d5c63') + ';font-size:22px;line-height:1.3}' +
    'p.lead{color:#555;margin:0 0 32px;line-height:1.6;font-size:15px}' +
    'a.btn{display:inline-block;padding:18px 40px;background:' + (isError ? '#6b7280' : '#0d5c63') +
    ';color:white;text-decoration:none;border-radius:10px;font-size:16px;font-weight:600;transition:transform .15s,background .2s;' +
    'box-shadow:0 4px 12px rgba(13,92,99,0.25);cursor:pointer;border:none}' +
    'a.btn:hover{background:' + (isError ? '#4b5563' : '#093f44') + ';transform:translateY(-1px)}' +
    'a.btn:active{transform:translateY(0)}' +
    '.hint{margin-top:22px;font-size:12px;color:#999;line-height:1.5}' +
    '</style></head><body>' +
    '<div class="box">' +
    '<h2>' + title + '</h2>' +
    '<p class="lead">' + subtitle + '</p>' +
    '<a href="' + url + '" target="_top" rel="noopener" class="btn">' + btnText + '</a>' +
    '<p class="hint">⚠️ ต้องคลิกปุ่มด้านบนด้วยตัวเอง — Apps Script iframe sandbox บล็อกการเปลี่ยนเส้นทางอัตโนมัติ</p>' +
    '</div>' +
    '</body></html>';
  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * startOAuth — frontend calls this via google.script.run to get the Google
 * OAuth URL, then navigates window.top to it. Server-side generation ensures
 * the state param is cached for CSRF verification on callback.
 *
 * @return {string} Google OAuth URL
 */
function startOAuth() {
  return getOAuthUrl();
}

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
 * logout — server-side session invalidation. Frontend should also clear
 * localStorage. Idempotent — safe to call with empty/invalid token.
 *
 * @param {string} sessionToken
 */
function logout(sessionToken) {
  destroySession(sessionToken);
  return { ok: true };
}
