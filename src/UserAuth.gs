// ============================================================
//  UserAuth.gs — Phase 1+2 (Option D: server-side OAuth callback)
//  Authentication + authorization helpers for Gmail-based access control
//  + รพ.สต. data scoping.
//
//  Architecture (see plan jiggly-leaping-pinwheel.md, decision #10 pivot):
//    Layer 1 (AuthN) — Frontend navigates window.top to Google OAuth URL
//                      → Google redirects back to Apps Script /exec?code=...
//                      → server exchanges code for token, gets email,
//                        creates session token (UUID)
//    Layer 2 (AuthZ) — Session token → user lookup in USERS sheet
//    Layer 3 (Scope) — computeUserScope pure helper for row-level filtering
//
//  Why not GIS: Apps Script serves HTML in sandboxed iframe at
//    `n-XXX-script.googleusercontent.com` (Google's domain). Google Cloud
//    Console forbids adding this as OAuth authorized origin (security).
//    Server-side OAuth flow avoids the iframe entirely by navigating the
//    top-level window to accounts.google.com.
// ============================================================

// ─────────────────────────────────────────────
//  OAuth callback flow (Phase 2 — pivot from GIS due to iframe limitation)
// ─────────────────────────────────────────────

/**
 * createOAuthState — generate random state param for CSRF protection.
 *
 * Stored in CacheService keyed by state value, TTL OAUTH_STATE_TTL_SEC.
 * After OAuth redirect back, `verifyOAuthState(state)` checks the cache.
 *
 * @return {string} Random 32-char hex string
 */
function createOAuthState() {
  const state = Utilities.getUuid().replace(/-/g, '');
  try {
    CacheService.getScriptCache().put('oauth_state_' + state, '1', OAUTH_STATE_TTL_SEC);
  } catch (e) { /* best-effort */ }
  return state;
}

/**
 * verifyOAuthState — check that state was issued by us (CSRF defense).
 * One-shot — state is consumed after verification.
 *
 * @param {string} state
 * @return {boolean}
 */
function verifyOAuthState(state) {
  if (!state) return false;
  const key = 'oauth_state_' + state;
  const cached = CacheService.getScriptCache().get(key);
  if (!cached) return false;
  try { CacheService.getScriptCache().remove(key); } catch (e) {}
  return true;
}

// ─────────────────────────────────────────────
//  PKCE (RFC 7636) — defense in depth on top of client_secret.
//  Google Web Application clients are confidential → client_secret is still
//  required. PKCE adds protection if the auth code is intercepted.
// ─────────────────────────────────────────────

/**
 * generateCodeVerifier — cryptographically secure random base64url string for PKCE.
 *
 * RFC 7636 §4.1: code_verifier is 43-128 chars from [A-Z][a-z][0-9]-._~,
 * with minimum 256 bits (32 bytes) of entropy.
 *
 * Entropy source: `Utilities.getUuid()` uses Java's SecureRandom under the hood
 * (per Google Apps Script docs) — cryptographically secure, unlike Math.random()
 * which uses xorshift128+ (good but not crypto-grade).
 *
 * 2 UUIDs concatenated → 64 hex chars → 32 bytes of entropy → 43 base64url chars.
 *
 * @return {string} PKCE code_verifier (43 chars, 256-bit entropy)
 */
function generateCodeVerifier() {
  const hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  const bytes = [];
  for (let i = 0; i < hex.length; i += 2) {
    bytes.push(parseInt(hex.substr(i, 2), 16));
  }
  return base64UrlEncodeBytes(bytes);
}

/**
 * computeCodeChallenge — S256 method: base64url(SHA256(verifier)).
 *
 * @param {string} verifier - PKCE code_verifier
 * @return {string} base64url-encoded SHA256 digest (no padding)
 */
function computeCodeChallenge(verifier) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, verifier);
  return base64UrlEncodeBytes(digest);
}

/**
 * base64UrlEncodeBytes — convert byte array → base64url string (RFC 4648 §5).
 *
 * Standard base64 uses `+/=`; base64url uses `-_` and strips padding.
 *
 * @param {Array.<number>} bytes
 * @return {string}
 */
function base64UrlEncodeBytes(bytes) {
  return Utilities.base64Encode(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * cachePkceVerifier — store code_verifier keyed by state for callback retrieval.
 * Same TTL as state (5 min) — both must survive the OAuth round-trip.
 *
 * @param {string} state
 * @param {string} verifier
 */
function cachePkceVerifier(state, verifier) {
  try {
    CacheService.getScriptCache().put('pkce_' + state, verifier, OAUTH_STATE_TTL_SEC);
  } catch (e) { /* best-effort */ }
}

/**
 * consumePkceVerifier — retrieve + delete code_verifier (one-shot).
 *
 * @param {string} state
 * @return {string} code_verifier, or empty string if not found / expired
 */
function consumePkceVerifier(state) {
  if (!state) return '';
  const key = 'pkce_' + state;
  const verifier = CacheService.getScriptCache().get(key);
  if (!verifier) return '';
  try { CacheService.getScriptCache().remove(key); } catch (e) {}
  return verifier;
}

/**
 * verifyGoogleToken — verify a GIS-issued ID token + create session.
 *
 * Used by Cloudflare-hosted frontend after GIS sign-in. Frontend sends the
 * ID token via POST to Apps Script API; this function:
 *   1. Verifies token signature via Google's tokeninfo endpoint
 *   2. Checks audience matches OAUTH_CLIENT_ID
 *   3. Checks issuer + expiry
 *   4. Looks up user in USERS sheet
 *   5. Creates session token, returns it
 *
 * On Apps Script iframe this approach failed (forbidden origin), but on
 * Cloudflare-hosted frontend GIS works normally — this function just
 * receives the resulting ID token.
 *
 * @param {string} idToken - JWT ID token from GIS credential response
 * @return {{authorized: boolean, sessionToken?: string, email?: string,
 *           role?: string, unit_code?: string, error?: string}}
 */
function verifyGoogleToken(idToken) {
  if (!idToken || typeof idToken !== 'string') {
    return { authorized: false, error: 'missing id token' };
  }
  try {
    const url = TOKENINFO_URL + '?id_token=' + encodeURIComponent(idToken);
    const response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (response.getResponseCode() !== 200) {
      return { authorized: false, error: 'tokeninfo HTTP ' + response.getResponseCode() };
    }
    const payload = JSON.parse(response.getContentText());

    if (payload.aud !== OAUTH_CLIENT_ID) {
      console.warn({step: 'verifyGoogleToken', msg: 'aud mismatch', aud: payload.aud});
      return { authorized: false, error: 'invalid audience' };
    }
    if (payload.iss !== 'accounts.google.com' &&
        payload.iss !== 'https://accounts.google.com') {
      return { authorized: false, error: 'invalid issuer' };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp < nowSec) {
      return { authorized: false, error: 'token expired' };
    }
    const email = normalizeEmail(payload.email);
    if (!email) {
      return { authorized: false, error: 'no email in token' };
    }

    const user = lookupUserByEmail(email);
    if (!user) {
      appendAudit(email, '', 'LOGIN_DENIED', 'email not in USERS sheet');
      return { authorized: false, error: 'user not authorized' };
    }
    if (!user.active) {
      appendAudit(email, user.unit_code, 'LOGIN_DENIED', 'inactive');
      return { authorized: false, error: 'user inactive' };
    }

    const sessionToken = createSessionToken(user);
    appendAudit(email, user.unit_code, 'LOGIN_SUCCESS', 'role=' + user.role);

    return {
      authorized:   true,
      sessionToken: sessionToken,
      email:        user.email,
      role:         user.role,
      unit_code:    user.unit_code,
    };
  } catch (e) {
    console.error({step: 'verifyGoogleToken', error: e.message});
    return { authorized: false, error: e.message };
  }
}

/**
 * getOAuthUrl — build Google OAuth URL with PKCE.
 *
 * Cloudflare frontend navigates here, user consents, Google redirects back
 * to OAUTH_FRONTEND_REDIRECT_URI (Cloudflare /auth/callback). Cloudflare
 * then calls exchangeOAuthCode(code, state) to complete the flow.
 *
 * PKCE flow:
 *   1. Generate code_verifier (random) + cache keyed by state
 *   2. Compute code_challenge = S256(verifier)
 *   3. Send code_challenge + method in auth URL
 *   4. On callback, retrieve verifier by state + send in token exchange
 *
 * @return {string} Fully-formed Google OAuth URL
 */
function getOAuthUrl() {
  const state     = createOAuthState();
  const verifier  = generateCodeVerifier();
  const challenge = computeCodeChallenge(verifier);
  cachePkceVerifier(state, verifier);

  const params = {
    client_id:             OAUTH_CLIENT_ID,
    redirect_uri:          OAUTH_FRONTEND_REDIRECT_URI,  // Cloudflare URL
    response_type:         'code',
    scope:                 OAUTH_SCOPES,
    state:                 state,
    code_challenge:        challenge,    // PKCE S256
    code_challenge_method: 'S256',
    prompt:                'select_account',  // always show account picker
    access_type:           'online',          // no refresh token needed
  };
  const query = Object.keys(params).map(function(k) {
    return k + '=' + encodeURIComponent(params[k]);
  }).join('&');
  return OAUTH_AUTH_URL + '?' + query;
}

/**
 * exchangeOAuthCode — exchange OAuth code for session token.
 *
 * Called by Cloudflare frontend after Google redirects back with ?code=...
 * This is a pure JSON API (no HTML redirect) — much cleaner than the old
 * Apps Script HTML redirect flow which got stuck in iframe sandbox.
 *
 * @param {string} code - OAuth authorization code from URL
 * @param {string} state - State from URL (must match what we cached)
 * @return {{authorized: boolean, sessionToken?: string, email?: string,
 *           role?: string, unit_code?: string, error?: string}}
 */
function exchangeOAuthCode(code, state) {
  // Step 1: CSRF check
  if (!verifyOAuthState(state)) {
    console.warn({step: 'exchangeOAuthCode', error: 'state mismatch (CSRF?)'});
    return { authorized: false, error: 'invalid state' };
  }
  // Step 2: Retrieve PKCE verifier (one-shot)
  const verifier = consumePkceVerifier(state);
  if (!verifier) {
    console.warn({step: 'exchangeOAuthCode', error: 'PKCE verifier missing/expired'});
    return { authorized: false, error: 'PKCE verifier expired (retry sign-in)' };
  }
  // Step 3: Exchange code + verifier for tokens (uses OAUTH_FRONTEND_REDIRECT_URI
  // to match what was sent in getOAuthUrl — Google validates this matches)
  const tokens = exchangeCodeForToken(code, verifier, OAUTH_FRONTEND_REDIRECT_URI);
  if (!tokens || tokens.error || !tokens.access_token) {
    return { authorized: false, error: (tokens && tokens.error) || 'code exchange failed' };
  }
  // Step 4: Get email
  const email = getEmailFromAccessToken(tokens.access_token);
  if (!email) {
    return { authorized: false, error: 'no email in userinfo' };
  }
  // Step 5: User lookup
  const user = lookupUserByEmail(email);
  if (!user) {
    appendAudit(email, '', 'LOGIN_DENIED', 'email not in USERS sheet');
    return { authorized: false, error: 'user not authorized' };
  }
  if (!user.active) {
    appendAudit(email, user.unit_code, 'LOGIN_DENIED', 'inactive');
    return { authorized: false, error: 'user inactive' };
  }
  // Step 6: Create session
  const sessionToken = createSessionToken(user);
  appendAudit(email, user.unit_code, 'LOGIN_SUCCESS', 'role=' + user.role);
  return {
    authorized:   true,
    sessionToken: sessionToken,
    email:        user.email,
    role:         user.role,
    unit_code:    user.unit_code,
  };
}

/**
 * exchangeCodeForToken — POST auth code + PKCE verifier to Google token endpoint.
 *
 * Requires:
 *   - OAUTH_CLIENT_SECRET in ScriptProperties (Google Web client = confidential)
 *   - code_verifier from PKCE flow (cached at getOAuthUrl time)
 *
 * Returns the parsed token response containing access_token + id_token, or an
 * error object with details for surfacing to the user.
 *
 * @param {string} code - Authorization code from OAuth redirect
 * @param {string} [codeVerifier] - PKCE code_verifier (required for PKCE flow)
 * @param {string} [redirectUri] - Override redirect_uri (must match what was
 *   sent in the original OAuth URL). Defaults to OAUTH_REDIRECT_URI for
 *   backward compat with legacy server-side flow.
 * @return {{access_token: string, id_token?: string, expires_in: number}|{error: string}}
 */
function exchangeCodeForToken(code, codeVerifier, redirectUri) {
  const secret = PropertiesService.getScriptProperties().getProperty(OAUTH_CLIENT_SECRET_PROP);
  if (!secret) {
    const msg = 'OAUTH_CLIENT_SECRET missing in ScriptProperties (key=' + OAUTH_CLIENT_SECRET_PROP + ')';
    console.error({step: 'exchangeCodeForToken', error: msg});
    return { error: msg };
  }
  if (!OAUTH_CLIENT_ID) {
    const msg = 'OAUTH_CLIENT_ID missing in ScriptProperties';
    console.error({step: 'exchangeCodeForToken', error: msg});
    return { error: msg };
  }
  try {
    const payload = {
      code:          code,
      client_id:     OAUTH_CLIENT_ID,
      client_secret: secret,             // required: Web client = confidential
      redirect_uri:  redirectUri || OAUTH_REDIRECT_URI,
      grant_type:    'authorization_code',
    };
    if (codeVerifier) {
      payload.code_verifier = codeVerifier;  // PKCE
    }
    const response = UrlFetchApp.fetch(OAUTH_TOKEN_URL, {
      method:             'post',
      muteHttpExceptions: true,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      payload: payload,
    });
    const body = response.getContentText();
    if (response.getResponseCode() !== 200) {
      let googleErr = 'HTTP ' + response.getResponseCode();
      try {
        const parsed = JSON.parse(body);
        if (parsed.error) googleErr = parsed.error + (parsed.error_description ? ' (' + parsed.error_description + ')' : '');
      } catch (e) { googleErr += ': ' + body.substring(0, 100); }
      console.error({step: 'exchangeCodeForToken', status: response.getResponseCode(),
                     body: body.substring(0, 300), googleError: googleErr});
      return { error: 'token endpoint: ' + googleErr };
    }
    return JSON.parse(body);
  } catch (e) {
    console.error({step: 'exchangeCodeForToken', error: e.message});
    return { error: e.message };
  }
}

/**
 * getEmailFromAccessToken — call Google userinfo endpoint with the access token.
 *
 * @param {string} accessToken
 * @return {string} Normalized email, or '' if unavailable
 */
function getEmailFromAccessToken(accessToken) {
  try {
    const response = UrlFetchApp.fetch(OAUTH_USERINFO_URL, {
      headers: { Authorization: 'Bearer ' + accessToken },
      muteHttpExceptions: true,
    });
    if (response.getResponseCode() !== 200) {
      console.error({step: 'getEmailFromAccessToken', status: response.getResponseCode()});
      return '';
    }
    const payload = JSON.parse(response.getContentText());
    return normalizeEmail(payload.email || '');
  } catch (e) {
    console.error({step: 'getEmailFromAccessToken', error: e.message});
    return '';
  }
}

/**
 * handleOAuthCallback — orchestrates the OAuth redirect-back flow.
 *
 * Called from doGet when ?code=&state= are present. Steps:
 *   1. Verify state (CSRF check)
 *   2. Exchange code for access token
 *   3. Get user email from userinfo endpoint
 *   4. Look up user in USERS sheet — deny if unknown/inactive
 *   5. Create session token, return for redirect
 *
 * @param {string} code - Auth code from URL
 * @param {string} state - State from URL
 * @return {{success: boolean, sessionToken?: string, email?: string, error?: string}}
 */
function handleOAuthCallback(code, state) {
  // Step 1: CSRF check
  if (!verifyOAuthState(state)) {
    console.warn({step: 'handleOAuthCallback', error: 'state mismatch (CSRF?)'});
    return { success: false, error: 'invalid state' };
  }
  // Step 2: Retrieve PKCE verifier (one-shot — must match code_challenge sent earlier)
  const verifier = consumePkceVerifier(state);
  if (!verifier) {
    console.warn({step: 'handleOAuthCallback', error: 'PKCE verifier missing/expired'});
    return { success: false, error: 'PKCE verifier expired (retry sign-in)' };
  }
  // Step 3: Exchange code + verifier for tokens
  const tokens = exchangeCodeForToken(code, verifier);
  if (!tokens || tokens.error || !tokens.access_token) {
    return { success: false, error: (tokens && tokens.error) || 'code exchange failed' };
  }
  // Step 4: Get email
  const email = getEmailFromAccessToken(tokens.access_token);
  if (!email) {
    return { success: false, error: 'no email in userinfo' };
  }
  // Step 5: User lookup
  const user = lookupUserByEmail(email);
  if (!user) {
    appendAudit(email, '', 'LOGIN_DENIED', 'email not in USERS sheet');
    return { success: false, error: 'user not authorized' };
  }
  if (!user.active) {
    appendAudit(email, user.unit_code, 'LOGIN_DENIED', 'inactive');
    return { success: false, error: 'user inactive' };
  }
  // Step 6: Create session
  const sessionToken = createSessionToken(user);
  appendAudit(email, user.unit_code, 'LOGIN_SUCCESS', 'role=' + user.role);
  return {
    success:      true,
    sessionToken: sessionToken,
    email:        user.email,
    role:         user.role,
    unit_code:    user.unit_code,
  };
}

// ─────────────────────────────────────────────
//  Pure helpers (no Apps Script services — testable in runAllTests)
// ─────────────────────────────────────────────

/**
 * normalizeEmail — lowercase, trim, and collapse Gmail aliases.
 *
 * Gmail treats these as identical inboxes:
 *   - user+tag@gmail.com   →  user@gmail.com      (strip +tag)
 *   - user@googlemail.com  →  user@gmail.com      (normalize domain)
 *
 * Gmail ignores dots (user.name@gmail.com == username@gmail.com) but we
 * PRESERVE dots — admin may rely on them for readability, and the Sheet
 * lookup is exact-match so dots would just need to be entered as-typed.
 *
 * Non-Gmail domains: lowercase + trim only (alias stripping is Gmail-specific).
 *
 * @param {string} email - Raw email (from GIS token or admin input)
 * @return {string} Normalized email, or '' if input is empty/non-string
 */
function normalizeEmail(email) {
  if (!email || typeof email !== 'string') return '';
  let e = email.trim().toLowerCase();
  // Gmail alias stripping: local-part may have +tag, domain may be googlemail.com
  const gmailMatch = e.match(/^([^+@]+)(\+[^@]*)?@(gmail\.com|googlemail\.com)$/);
  if (gmailMatch) {
    e = gmailMatch[1] + '@gmail.com';
  }
  return e;
}

/**
 * hasRole — pure: returns true if user.role rank >= minRole rank.
 *
 * @param {{role: string}|null} user - User object from requireAuth()
 * @param {string} minRole - One of ROLES.* values
 * @return {boolean} true if user meets minimum role requirement
 */
function hasRole(user, minRole) {
  if (!user || !user.role) return false;
  const userRank = ROLE_RANK[user.role];
  const reqRank  = ROLE_RANK[minRole];
  if (userRank === undefined || reqRank === undefined) return false;
  return userRank >= reqRank;
}

/**
 * filterByTambon — pure: filter Sheet data rows by visible tambon names.
 *
 * Replaces the old filterByUnits (which used unit_code column injected during
 * sync). Tambon-based scoping reads the native 'ตำบล' column directly from
 * 3doctor export data — no injection/mapping needed.
 *
 * Empty/null `visibleTambons` returns rows unchanged (SUPER_ADMIN sees all).
 * If 'ตำบล' column is missing, returns rows unchanged (backward compat).
 *
 * @param {Array.<Array.<*>>} rows - 2D array of data rows
 * @param {Array.<string>} headers - Header row (used to find ตำบล col idx)
 * @param {Array.<string>} visibleTambons - Tambon names user can see
 * @return {Array.<Array.<*>>} Filtered rows
 */
function filterByTambon(rows, headers, visibleTambons) {
  if (!visibleTambons || visibleTambons.length === 0) return rows;
  var tIdx = headers.indexOf('ตำบล');
  if (tIdx === -1) return rows;  // backward compat: no ตำบล column
  var visibleSet = new Set(visibleTambons.map(function(t) { return String(t).trim(); }));
  return rows.filter(function(r) {
    var raw = r[tIdx];
    var tambon = String(raw == null ? '' : raw).trim();
    return visibleSet.has(tambon);
  });
}

/**
 * computeUserScope — returns list of tambon names visible to a user.
 *
 * Tambon-based scoping with dual-path resolution:
 *   1. If user.tambon exists (future USERS schema) → use directly
 *   2. If user.unit_code exists (current USERS schema) → lookup UNITS sheet
 *      (code → tambon mapping already there — no migration needed)
 *
 * This means EXISTING USERS sheet works WITHOUT migration — the UNITS sheet
 * (code | name | tambon) bridges unit_code to tambon automatically.
 *
 * Security: non-admins without resolvable tambon get sentinel ['__NO_TAMBON__']
 * which matches nothing → empty results → no data leak.
 *
 * @param {{role: string, tambon?: string, unit_code?: string}|null} user
 * @return {Array.<string>} Tambon names (empty = SUPER_ADMIN sees all)
 */
function computeUserScope(user) {
  if (!user) return ['__NO_TAMBON__'];
  if (user.role === ROLES.SUPER_ADMIN) return [];

  // Path 1: direct tambon field (if USERS sheet has been extended)
  if (user.tambon) {
    var direct = user.tambon.split(',').map(function(t) { return t.trim(); }).filter(function(t) { return t; });
    if (direct.length > 0) return direct;
  }

  // Path 2: lookup unit_code → tambon from UNITS sheet (backward compat)
  if (user.unit_code) {
    var units = getUnitsList();
    var mapped = [];
    units.forEach(function(u) {
      if (u.code === user.unit_code && u.tambon) mapped.push(u.tambon);
    });
    if (mapped.length > 0) return mapped;
  }

  // No resolvable tambon → sentinel (no data leak)
  return ['__NO_TAMBON__'];
}

// ─────────────────────────────────────────────
//  GIS token verification (Phase 2)
// ─────────────────────────────────────────────
//  Session token management (used by both GIS-pivot-legacy and current OAuth flow)
// ─────────────────────────────────────────────

/**
 * createSessionToken — generate UUID session token + cache user under it.
 *
 * Token format: `Utilities.getUuid()` (RFC 4122 v4 UUID).
 * Cache key: `sess_<token>` → JSON.stringify(user), TTL SESSION_TTL_SEC.
 *
 * @param {{email, unit_code, role, active}} user - User object to bind to session
 * @return {string} Session token (UUID)
 */
function createSessionToken(user) {
  const token = Utilities.getUuid();
  const cache = CacheService.getScriptCache();
  try {
    cache.put('sess_' + token, JSON.stringify(user), SESSION_TTL_SEC);
  } catch (e) {
    console.error({step: 'createSessionToken', error: e.message});
  }
  return token;
}

/**
 * destroySession — invalidate a session token (logout).
 *
 * @param {string} sessionToken
 */
function destroySession(sessionToken) {
  if (!sessionToken) return;
  try {
    CacheService.getScriptCache().remove('sess_' + sessionToken);
  } catch (e) { /* best-effort */ }
}

/**
 * lookupUserByEmail — read USERS sheet + return matching user record.
 *
 * Returns null for unknown email OR inactive user. Reads fresh from Sheet
 * on every call (no cache) — callers that want caching should wrap with
 * CacheService at a higher level (e.g., session token resolution).
 *
 * @param {string} email - Email (will be normalized before lookup)
 * @return {{email, unit_code, role, active}|null}
 */
function lookupUserByEmail(email) {
  if (!email) return null;
  const target = normalizeEmail(email);
  const users = readUsers();
  const match = users.find(function(u) { return u.email === target; });
  if (!match) return null;
  return {
    email:     match.email,
    unit_code: match.unit_code,
    tambon:    match.tambon,
    role:      match.role,
    active:    match.active,
  };
}

// ─────────────────────────────────────────────
//  Session-based auth checks (called from API endpoints)
// ─────────────────────────────────────────────

/**
 * getSessionUser — resolve session token → current user object.
 *
 * Reads session token from CacheService. Returns null if:
 *   - token is empty/missing
 *   - token not in cache (expired or invalid)
 *
 * **Rolling session**: refreshes TTL on each successful access, so active
 * users don't get logged out every hour. Idle users still expire after
 * SESSION_TTL_SEC of inactivity.
 *
 * Note: does NOT re-check USERS sheet active flag — that's checked at token
 * creation time. If admin disables a user mid-session, session stays valid
 * until TTL expires (max 1 hour of inactivity).
 *
 * @param {string} sessionToken
 * @return {{email, unit_code, role, active}|null}
 */
function getSessionUser(sessionToken) {
  if (!sessionToken) return null;
  const cache = CacheService.getScriptCache();
  const key   = 'sess_' + sessionToken;
  const cached = cache.get(key);
  if (!cached) return null;
  try {
    const user = JSON.parse(cached);
    // Rolling session — refresh TTL on access (best-effort, no throw on failure)
    try { cache.put(key, cached, SESSION_TTL_SEC); } catch (e) {}
    return user;
  } catch (e) {
    return null;
  }
}

/**
 * requireAuth — validate session token + minimum role.
 *
 * Returns user object on success, null on failure. Null-return pattern matches
 * existing SyncApi.gs convention so callers can branch cleanly:
 *
 *   function getNcdsJson(sessionToken) {
 *     const user = requireAuth(sessionToken, ROLES.STAFF);
 *     if (!user) return { error: 'unauthorized' };
 *     // ... rest of endpoint
 *   }
 *
 * @param {string} sessionToken - Token from frontend (localStorage)
 * @param {string} [minRole=ROLES.STAFF] - Minimum role required
 * @return {{email,unit_code,role,active}|null}
 */
function requireAuth(sessionToken, minRole) {
  const role = minRole || ROLES.STAFF;
  const user = getSessionUser(sessionToken);
  if (!user) return null;
  if (!hasRole(user, role)) return null;
  return user;
}

/**
 * getUserScope — convenience: user object → list of visible tambon names.
 *
 * Tambon-based scoping — reads user.tambon directly (no UNITS sheet lookup).
 *
 * @param {{role: string, tambon?: string}} user - From requireAuth()
 * @return {Array.<string>} Tambon names visible to user (empty = all)
 */
function getUserScope(user) {
  if (!user) return [];
  return computeUserScope(user);
}

/**
 * getUnitsList — read active units from UNITS sheet (cached).
 *
 * @return {Array.<{code: string, name: string, tambon: string}>}
 *         Empty array if UNITS sheet doesn't exist or has no active rows.
 */
function getUnitsList() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('unitsList');
  if (cached) {
    try { return JSON.parse(cached); } catch (e) { /* fall through */ }
  }
  const units = readUnits();
  try { cache.put('unitsList', JSON.stringify(units), USER_CACHE_TTL_SEC); } catch (e) {}
  return units;
}

// ─────────────────────────────────────────────
//  Cache invalidation (call after admin edits UNITS sheet)
// ─────────────────────────────────────────────

/**
 * invalidateUnitsCache — clear cached UNITS list. Call after admin edits UNITS.
 */
function invalidateUnitsCache() {
  try {
    CacheService.getScriptCache().remove('unitsList');
  } catch (e) { /* best-effort */ }
}
