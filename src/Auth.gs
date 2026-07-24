// ============================================================
//  Auth.gs — Phase 2 step 2.3 (extracted from code.gs)
//  Authentication + cookie helpers
//  - doLogin: GET login page → extract csrf → POST checkLogin → return session
//  - extractCookies: parse Set-Cookie headers from UrlFetchApp response
//  - buildCookieHeader: serialize cookie object → "k=v; k=v" string
// ============================================================

// ─────────────────────────────────────────────
//  Step 1: Auto-Login (GET csrf → POST login)
// ─────────────────────────────────────────────

/**
 * Authenticates against 3doctor.hss.moph.go.th and returns a session.
 *
 * Process: GET login page → extract csrf_token + cookies → POST checkLogin →
 * return session object with ci_session + all cookies.
 *
 * @param {string} pid - User PID (13-digit national ID)
 * @param {string} password - User password
 * @return {{ciSession: string, csrfCookie: string, allCookies: Object}|null}
 *         Session object, or null if any step fails (logged via console.error)
 */
function doLogin(pid, password) {
  // 1a: GET หน้า login → รับ csrf_token จาก HTML + cookie เริ่มต้น
  // Retry 3 ครั้งเพื่อรองรับ Google → 3doctor network instability
  const MAX_LOGIN_RETRY = 3;
  const LOGIN_RETRY_DELAY = 5000;

  let loginPageRes;
  for (let attempt = 1; attempt <= MAX_LOGIN_RETRY; attempt++) {
    console.log("→ GET หน้า login... (attempt " + attempt + "/" + MAX_LOGIN_RETRY + ")");
    try {
      loginPageRes = UrlFetchApp.fetch(CONFIG.LOGIN_PAGE, {
        method: "GET",
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" },
        muteHttpExceptions: true,
        followRedirects: true,
        deadline: 60,
      });
      break;
    } catch (e) {
      console.error({step: "doLogin GET login page", attempt: attempt, error: e.message, name: e.name});
      if (attempt < MAX_LOGIN_RETRY) {
        console.log("   ⏳ รอ " + (LOGIN_RETRY_DELAY / 1000) + "s แล้วลองใหม่...");
        Utilities.sleep(LOGIN_RETRY_DELAY);
      } else {
        console.error("❌ GET login page ล้มเหลวหลัง " + MAX_LOGIN_RETRY + " ครั้ง");
        return null;
      }
    }
  }

  if (!loginPageRes || loginPageRes.getResponseCode() !== 200) {
    console.error({step: "doLogin GET login page", status: loginPageRes ? loginPageRes.getResponseCode() : "null"});
    return null;
  }

  // แยก csrf_token จาก hidden input
  const html = loginPageRes.getContentText();
  const csrfMatch = html.match(/name=["']csrf_token["'][^>]*value=["']([a-f0-9]+)["']/i)
                 || html.match(/value=["']([a-f0-9]{32})["'][^>]*name=["']csrf_token["']/i);
  if (!csrfMatch) {
    console.error({step: "doLogin csrf_token", msg: "csrf_token not found in HTML", snippet: html.substring(0, 400)});
    return null;
  }
  const csrfToken = csrfMatch[1];
  console.log("   csrf_token: " + csrfToken);

  // แยก cookie จาก login page
  const pageCookies = extractCookies(loginPageRes);
  console.log("   page cookies: " + JSON.stringify(Object.keys(pageCookies)));

  // 1b: POST checkLogin
  console.log("→ POST checkLogin...");
  const payload = "csrf_token=" + encodeURIComponent(csrfToken) +
                  "&pid="        + encodeURIComponent(pid) +
                  "&password="   + encodeURIComponent(password);

  let loginRes;
  try {
    loginRes = UrlFetchApp.fetch(CONFIG.LOGIN_URL, {
      method: "POST",
      headers: {
        "Content-Type":    "application/x-www-form-urlencoded; charset=UTF-8",
        "Cookie":          buildCookieHeader(pageCookies),
        "User-Agent":      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "X-Requested-With":"XMLHttpRequest",
        "Referer":         CONFIG.LOGIN_PAGE,
        "Origin":          CONFIG.BASE_URL,
      },
      payload:          payload,
      muteHttpExceptions: true,
      followRedirects:  false,
      deadline:         60,
    });
  } catch (e) {
    console.error(e);
    console.error({step: "doLogin POST checkLogin"});
    return null;
  }

  console.log({step: "doLogin checkLogin", status: loginRes.getResponseCode(), body: loginRes.getContentText().substring(0, 200)});

  // รวม cookie เก่า + cookie ใหม่จาก response
  const newCookies = extractCookies(loginRes);
  const allCookies = Object.assign({}, pageCookies, newCookies);
  console.log("   all cookies: " + JSON.stringify(Object.keys(allCookies)));

  if (!allCookies["ci_session"]) {
    console.error({step: "doLogin", msg: "ci_session cookie missing — login failed"});
    return null;
  }

  return {
    ciSession:  allCookies["ci_session"],
    csrfCookie: allCookies["csrf_cookie_name"] || "",
    allCookies: allCookies,
  };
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
