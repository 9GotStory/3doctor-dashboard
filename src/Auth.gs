// ============================================================
//  Auth.gs — Authentication + CodeIgniter 4 session/cookie helpers
//  - doLogin: GET login page → extract CSRF fields → POST checkLogin → return session
//  - getSessionCookieValue: resolve 3doctor_ci4_session > ci_session > *session*
//  - extractLoginCsrfFields: support csrf_token, csrf_test_name, hybrid forms & cookie fallback
//  - updateSessionCookies: rotate Set-Cookie headers into session state
//  - extractCookies: parse Set-Cookie headers from UrlFetchApp response
//  - buildCookieHeader: serialize cookie object → "k=v; k=v" string
// ============================================================

// ─────────────────────────────────────────────
//  Step 1: Auto-Login (GET csrf → POST login)
// ─────────────────────────────────────────────

/**
 * Authenticates against 3doctor.hss.moph.go.th (CodeIgniter 4) and returns a session.
 *
 * Process: GET login page → extract CSRF fields + cookies → POST checkLogin →
 * return session object with 3doctor_ci4_session (or legacy ci_session) + all cookies.
 *
 * @param {string} pid - User PID (13-digit national ID)
 * @param {string} password - User password
 * @param {function(string): void} [logFn] - Optional UI log callback (receives PII-masked diagnostics)
 * @return {{ciSession: string, csrfCookie: string, allCookies: Object}|null}
 *         Session object, or null if any step fails (logged via console.error / logFn)
 */
function doLogin(pid, password, logFn) {
  const emit = typeof logFn === 'function' ? logFn : null;

  // 1a: GET หน้า login → รับ CSRF fields จาก HTML + cookie เริ่มต้น
  console.log("→ GET หน้า login...");
  let loginPageRes;
  try {
    loginPageRes = UrlFetchApp.fetch(CONFIG.LOGIN_PAGE, {
      method: "GET",
      headers: { "User-Agent": "Mozilla/5.0" },
      muteHttpExceptions: true,
      followRedirects: true,
    });
  } catch (e) {
    const safeErr = maskPII(e && e.message ? e.message : String(e));
    console.error({step: "doLogin GET login page", error: safeErr});
    if (emit) emit("❌ Login GET ล้มเหลว: " + safeErr);
    return null;
  }

  const pageStatus = loginPageRes.getResponseCode();
  if (pageStatus !== 200) {
    const safeSnippet = maskPII((loginPageRes.getContentText() || "").substring(0, 1000)).substring(0, 200);
    console.error({step: "doLogin GET login page", status: pageStatus, snippet: safeSnippet});
    if (emit) emit("❌ Login page HTTP " + pageStatus + (safeSnippet ? ": " + safeSnippet : ""));
    return null;
  }

  // แยก cookie + CSRF fields (csrf_token / csrf_test_name / hybrid / cookie fallback)
  const html = loginPageRes.getContentText() || "";
  const pageCookies = extractCookies(loginPageRes);
  console.log("   page cookies: " + JSON.stringify(Object.keys(pageCookies)));

  const csrfFields = extractLoginCsrfFields(html, pageCookies);
  const csrfFieldNames = Object.keys(csrfFields);
  if (csrfFieldNames.length === 0) {
    const safeSnippet = maskPII(html.substring(0, 1000)).substring(0, 300);
    console.error({step: "doLogin csrf", msg: "CSRF field not found in HTML or cookies", snippet: safeSnippet});
    if (emit) emit("❌ ไม่พบ CSRF token ในหน้า login");
    return null;
  }
  console.log("   csrf fields: " + JSON.stringify(csrfFieldNames));

  // 1b: POST checkLogin
  console.log("→ POST checkLogin...");
  const payloadParts = csrfFieldNames.map(function(k) {
    return encodeURIComponent(k) + "=" + encodeURIComponent(csrfFields[k]);
  });
  payloadParts.push("pid=" + encodeURIComponent(pid));
  payloadParts.push("password=" + encodeURIComponent(password));
  const payload = payloadParts.join("&");

  let loginRes;
  try {
    loginRes = UrlFetchApp.fetch(CONFIG.LOGIN_URL, {
      method: "POST",
      headers: {
        "Content-Type":     "application/x-www-form-urlencoded; charset=UTF-8",
        "Cookie":           buildCookieHeader(pageCookies),
        "User-Agent":       "Mozilla/5.0",
        "X-Requested-With": "XMLHttpRequest",
        "Referer":          CONFIG.LOGIN_PAGE,
        "Origin":           CONFIG.BASE_URL,
      },
      payload:            payload,
      muteHttpExceptions: true,
      followRedirects:    false,  // อย่า follow เพื่อจับ Set-Cookie
    });
  } catch (e) {
    const safeErr = maskPII(e && e.message ? e.message : String(e));
    console.error({step: "doLogin POST checkLogin", error: safeErr});
    if (emit) emit("❌ Login POST ล้มเหลว: " + safeErr);
    return null;
  }

  const loginCode = loginRes.getResponseCode();
  const loginBody = loginRes.getContentText() || "";
  const safeBody  = maskPII(loginBody.substring(0, 1000)).substring(0, 200);
  console.log({step: "doLogin checkLogin", status: loginCode, body: safeBody});

  if (loginCode >= 400) {
    console.error({step: "doLogin checkLogin", msg: "HTTP error on login", status: loginCode, body: safeBody});
    if (emit) emit("❌ Login HTTP " + loginCode + (safeBody ? ": " + safeBody : ""));
    return null;
  }

  // ตรวจ JSON failure body (เช่น status: false / success: false)
  if (loginBody.trim().indexOf("{") === 0) {
    try {
      const parsedLogin = JSON.parse(loginBody);
      if (parsedLogin && (parsedLogin.status === false || parsedLogin.success === false)) {
        console.error({step: "doLogin checkLogin", msg: "Login rejected by server", body: safeBody});
        if (emit) emit("❌ Login ถูกปฏิเสธ: " + safeBody);
        return null;
      }
    } catch (e) { /* non-JSON body ignored */ }
  }

  // รวม cookie เก่า + cookie ใหม่จาก response
  const newCookies = extractCookies(loginRes);
  const allCookies = Object.assign({}, pageCookies, newCookies);
  console.log("   all cookies: " + JSON.stringify(Object.keys(allCookies)));

  const sessionId = getSessionCookieValue(allCookies);
  if (!sessionId) {
    console.error({step: "doLogin", msg: "Session cookie missing — login failed", cookies: Object.keys(allCookies)});
    if (emit) emit("❌ ไม่พบ session cookie หลัง login (cookies: " + Object.keys(allCookies).join(", ") + ")");
    return null;
  }

  return {
    ciSession:  sessionId,
    csrfCookie: allCookies[CONFIG.CSRF_COOKIE_NAME] || "",
    allCookies: allCookies,
  };
}

// ─────────────────────────────────────────────
//  CodeIgniter 4 Session & CSRF Helpers (pure)
// ─────────────────────────────────────────────

/**
 * getSessionCookieValue(cookies) — resolves the active session cookie value.
 * Priority: `3doctor_ci4_session` (CI4) -> `ci_session` (legacy CI3) -> first `*session*` cookie.
 *
 * @param {Object.<string, string>|null} cookies - Cookie name -> value map
 * @return {string} Session cookie value, or "" if none found
 */
function getSessionCookieValue(cookies) {
  if (!cookies || typeof cookies !== 'object') return "";
  if (typeof cookies["3doctor_ci4_session"] === 'string' && cookies["3doctor_ci4_session"].trim()) {
    return cookies["3doctor_ci4_session"].trim();
  }
  if (typeof cookies["ci_session"] === 'string' && cookies["ci_session"].trim()) {
    return cookies["ci_session"].trim();
  }
  const keys = Object.keys(cookies);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (/session/i.test(k) && typeof cookies[k] === 'string' && cookies[k].trim()) {
      return cookies[k].trim();
    }
  }
  return "";
}

/**
 * extractLoginCsrfFields(html, pageCookies) — extracts CSRF hidden input fields from
 * login HTML, supporting `csrf_token`, `csrf_test_name`, hybrid forms, and cookie fallback
 * (`csrf_cookie_name` -> `csrf_test_name`).
 *
 * @param {string} html - Login page HTML
 * @param {Object.<string, string>} [pageCookies] - Cookies returned by GET login page
 * @return {Object.<string, string>} Map of CSRF field name -> token value
 */
function extractLoginCsrfFields(html, pageCookies) {
  const fields = {};
  const text = typeof html === 'string' ? html : '';
  const cookies = (pageCookies && typeof pageCookies === 'object') ? pageCookies : {};

  // Scan each <input ...> tag independently so attributes cannot span across adjacent inputs
  const inputRe = /<input\b[^>]*>/gi;
  let match;
  while ((match = inputRe.exec(text)) !== null) {
    const tag = match[0];
    const nameMatch = tag.match(/\bname\s*=\s*["']([^"']+)["']/i);
    const valMatch  = tag.match(/\bvalue\s*=\s*["']([^"']+)["']/i);
    if (!nameMatch || !valMatch) continue;
    const name = nameMatch[1];
    const val  = valMatch[1].trim();
    if (!val) continue;
    if ((name === 'csrf_token' || name === CONFIG.CSRF_FIELD_NAME) && !fields[name]) {
      fields[name] = val;
    }
  }

  // Cookie fallback for CI4 csrf_test_name when not present in HTML inputs
  const cookieCsrf = cookies[CONFIG.CSRF_COOKIE_NAME];
  if (!fields[CONFIG.CSRF_FIELD_NAME] && typeof cookieCsrf === 'string' && cookieCsrf.trim()) {
    fields[CONFIG.CSRF_FIELD_NAME] = cookieCsrf.trim();
  }

  return fields;
}

/**
 * updateSessionCookies(session, response) — merges Set-Cookie headers from an HTTP
 * response into session state, updating `allCookies`, `ciSession`, and `csrfCookie`.
 *
 * @param {Object} session - Session object from doLogin()
 * @param {GoogleAppsScript.URL_Fetch.HTTPResponse} response - Response object
 * @return {Object} Updated session object
 */
function updateSessionCookies(session, response) {
  if (!session || typeof session !== 'object' || !response) return session;
  const newCookies = extractCookies(response);
  session.allCookies = Object.assign({}, session.allCookies || {}, newCookies);
  const sid = getSessionCookieValue(session.allCookies);
  if (sid) session.ciSession = sid;
  if (session.allCookies[CONFIG.CSRF_COOKIE_NAME]) {
    session.csrfCookie = session.allCookies[CONFIG.CSRF_COOKIE_NAME];
  }
  return session;
}

// ─────────────────────────────────────────────
//  Cookie Helpers
// ─────────────────────────────────────────────

/**
 * Extracts cookies from a UrlFetchApp response's Set-Cookie headers.
 *
 * @param {GoogleAppsScript.URL_Fetch.HTTPResponse} response - Response object
 * @return {Object.<string, string>} Cookie name → value map
 */
function extractCookies(response) {
  const cookies = {};
  const headers = response.getAllHeaders();
  let setCookieValues = headers["Set-Cookie"] || headers["set-cookie"] || [];
  if (typeof setCookieValues === "string") setCookieValues = [setCookieValues];

  setCookieValues.forEach(str => {
    const nameVal = str.split(";")[0].trim();
    const eq      = nameVal.indexOf("=");
    if (eq > 0) {
      cookies[nameVal.substring(0, eq).trim()] = nameVal.substring(eq + 1).trim();
    }
  });
  return cookies;
}

/**
 * Serializes a cookie object into an HTTP Cookie header string.
 *
 * @param {Object.<string, string>} obj - Cookie name → value map
 * @return {string} Header value like "k1=v1; k2=v2"
 */
function buildCookieHeader(obj) {
  return Object.entries(obj).map(([k, v]) => k + "=" + v).join("; ");
}
