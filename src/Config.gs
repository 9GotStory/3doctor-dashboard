// ============================================================
//  3Doctor Dashboard — Apps Script
//  Version: 4.0.0  (Multi-module: NCDs + CARB + ผู้สูงอายุ)
//  สสอ.สอง — อำเภอสอง จังหวัดแพร่
//
//  File: Config.gs (Phase 2 step 2.1 — extracted from code.gs)
//  Contents: CONFIG + MODULE_REGISTRY + MODULE_GROUPS
//            + validateModuleRegistry + IIFE validateOnLoad + resolveModules
// ============================================================

// ─────────────────────────────────────────────
//  CONFIG  (แก้ค่าตรงนี้เท่านั้น) — frozen เพื่อป้องกัน accidental mutation
// ─────────────────────────────────────────────
const CONFIG = deepFreeze({
  BASE_URL:   "https://3doctor.hss.moph.go.th",
  LOGIN_PAGE: "https://3doctor.hss.moph.go.th/main/login",
  LOGIN_URL:  "https://3doctor.hss.moph.go.th/main/checkLogin",

  // Phase 5.x: fallback IP for DNS resolution issues (Google → Thailand routing)
  // If normal fetch fails, try via IP directly with Host header
  FALLBACK_IP: "96.30.64.152",

  // NCDs
  NCDS_EXPORT_URL:     "https://3doctor.hss.moph.go.th/main/export-osm-ncds",
  NCDS_EXPORT_PAYLOAD: "report_pv=54-%E0%B9%81%E0%B8%9E%E0%B8%A3%E0%B9%88" +
                       "&report_ap=5406-%E0%B8%AA%E0%B8%AD%E0%B8%87" +
                       "&report_tb=&report_hosp=&report_budget=2569",
  NCDS_SHEET_NAME:     "NCDS_DATA",
  NCDS_META_KEY:       "NCDS",

  // CARB (ชวนนับคาร์บ)
  CARB_EXPORT_URL:     "https://3doctor.hss.moph.go.th/main/export-carb-health",
  CARB_EXPORT_PAYLOAD: "report_pv=54-%E0%B9%81%E0%B8%9E%E0%B8%A3%E0%B9%88" +
                       "&report_ap=5406-%E0%B8%AA%E0%B8%AD%E0%B8%87" +
                       "&report_tb=&report_hosp=",
  CARB_SHEET_NAME:     "CARB_DATA",
  CARB_META_KEY:       "CARB",

  // ผู้สูงอายุ — รอคัดกรอง
  ELDERLY_WAIT_URL:     "https://3doctor.hss.moph.go.th/main/export-elderly-wait",
  ELDERLY_WAIT_PAYLOAD: "bgYear=2569&report_pv=54-%E0%B9%81%E0%B8%9E%E0%B8%A3%E0%B9%88" +
                        "&report_ap=5406-%E0%B8%AA%E0%B8%AD%E0%B8%87&report_tb=&report_hosp=",
  ELDERLY_WAIT_SHEET:   "ELDERLY_WAIT",
  ELDERLY_WAIT_KEY:     "ELDERLY_WAIT",

  // ผู้สูงอายุ — ผลการคัดกรอง
  ELDERLY_OK_URL:       "https://3doctor.hss.moph.go.th/main/export-elderly-success",
  ELDERLY_OK_PAYLOAD:   "bgYear=2569&report_pv=54-%E0%B9%81%E0%B8%9E%E0%B8%A3%E0%B9%88" +
                        "&report_ap=5406-%E0%B8%AA%E0%B8%AD%E0%B8%87&report_tb=&report_hosp=",
  ELDERLY_OK_SHEET:     "ELDERLY_OK",
  ELDERLY_OK_KEY:       "ELDERLY_OK",

  // Shared
  PROP_PID:      "LOGIN_PID",
  PROP_PASSWORD: "LOGIN_PASSWORD",
  META_SHEET:    "META",

  // Auto-retry: key เก็บ trigger ID ไว้ลบทีหลัง
  RETRY_TRIGGER_KEY: "RETRY_TRIGGER_ID",
  RETRY_DELAY_MIN:   10,   // ลองใหม่หลังจาก 10 นาที
  RETRY_MAX:         5,    // ลองสูงสุด 5 ครั้ง (เว้นการ trigger ปกติทุก 6 ชม.)
  RETRY_COUNT_KEY:   "RETRY_COUNT",

  // Per-module fetch tuning (single source of truth สำหรับ timing/retry)
  MODULE_MAX_RETRY:        2,     // retry ภายใน function ต่อ module
  MODULE_RETRY_DELAY_MS:   5000,  // ระหว่าง retry ภายใน function
  INTER_MODULE_DELAY_MS:   2000,  // พักระหว่าง module เพื่อ reduce server load

  // Lock timeout (ms) — LockService สำหรับป้องกัน concurrent writes
  LOCK_TIMEOUT_MS:         30000,
});

// ─────────────────────────────────────────────
//  Roles + Access Control (Phase 1 — added for Gmail login + รพ.สต. scoping)
//  See plan: jiggly-leaping-pinwheel.md
// ─────────────────────────────────────────────

/**
 * ROLES — three-tier role enum for user authorization.
 *   SUPER_ADMIN — สสอ. staff; sees all units + can run sync
 *   UNIT_ADMIN  — หัวหน้า รพ.สต.; sees own unit
 *   STAFF       — พนักงาน; same scope as UNIT_ADMIN (own unit) — role label
 *                 reserved for future audit/permission refinement
 */
const ROLES = deepFreeze({
  SUPER_ADMIN: 'SUPER_ADMIN',
  UNIT_ADMIN:  'UNIT_ADMIN',
  STAFF:       'STAFF',
});

/** ROLE_RANK — higher rank = more permissions. Used by hasRole() comparisons. */
const ROLE_RANK = deepFreeze({
  STAFF:       1,
  UNIT_ADMIN:  2,
  SUPER_ADMIN: 3,
});

/** Sheet name constants for user directory + unit registry + audit log. */
const USER_SHEET  = 'USERS';
const UNIT_SHEET  = 'UNITS';
const AUDIT_SHEET = 'AUDIT_LOG';

/** Schema constant — column name injected into all 4 data sheets during Phase 1 migration. */
const UNIT_CODE_COL = 'unit_code';

/** Cache TTLs — match existing elderlyJson TTL pattern. */
const USER_CACHE_TTL_SEC  = 300;  // 5 min
const SCOPE_CACHE_TTL_SEC = 300;

/**
 * OAUTH_CLIENT_ID — read from ScriptProperties at script load.
 *
 * Stored in ScriptProperties (NOT hardcoded) so it doesn't leak to git.
 * Set via Apps Script Editor → Project Settings → Script properties →
 * add key `OAUTH_CLIENT_ID` with the Client ID value
 * (format: `xxxxxxxx.apps.googleusercontent.com`).
 *
 * The IIFE below caches the value at script-load so subsequent reads during
 * a single execution are free (PropertiesService calls are ~50-100ms each).
 */
const OAUTH_CLIENT_ID = (function() {
  try {
    return PropertiesService.getScriptProperties().getProperty('OAUTH_CLIENT_ID') || '';
  } catch (e) {
    console.warn({step: 'Config.OAUTH_CLIENT_ID', error: e.message});
    return '';
  }
})();

/**
 * OAUTH_CLIENT_SECRET_PROP — ScriptProperties KEY NAME for OAuth client secret.
 *
 * Value lives in ScriptProperties under this key. Set via Apps Script Editor →
 * Project Settings → Script properties → add key `OAUTH_CLIENT_SECRET` with
 * the secret value (format: `GOCSPX-xxxx`).
 *
 * Used in `exchangeCodeForToken()` via:
 *   PropertiesService.getScriptProperties().getProperty(OAUTH_CLIENT_SECRET_PROP)
 */
const OAUTH_CLIENT_SECRET_PROP = 'OAUTH_CLIENT_SECRET';

/**
 * OAUTH_REDIRECT_URI — Apps Script /exec URL. MUST match exactly an
 * entry in "Authorized redirect URIs" in Google Cloud Console OAuth Client ID.
 *
 * Reads from ScriptProperties first (admin-configurable without redeploy),
 * falls back to hardcoded production URL.
 *
 * ⚠ Authorized redirect URIs in Google Cloud Console MUST contain this exact
 *   URL. Otherwise OAuth flow fails with redirect_uri_mismatch.
 *
 * ⚠ If you change this, also update Google Cloud Console → Credentials →
 *   OAuth Client ID → Authorized redirect URIs.
 */
const OAUTH_REDIRECT_URI = (function() {
  try {
    const fromProps = PropertiesService.getScriptProperties().getProperty('OAUTH_REDIRECT_URI');
    if (fromProps) return fromProps;
  } catch (e) {
    console.warn({step: 'Config.OAUTH_REDIRECT_URI', error: e.message});
  }
  // Fallback — production URL (plain /exec, no /u/0/ — simpler + works in
  // Cloudflare-frontend context where multi-account issue doesn't apply)
  return 'https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/exec';
})();

/**
 * FRONTEND_URL — Cloudflare Pages URL where the React frontend is hosted.
 *
 * Used as the OAuth redirect URI for the post-auth callback. After Google
 * redirects back here with ?code=..., the Cloudflare frontend reads the code
 * and calls Apps Script's exchangeCode endpoint to complete the flow.
 *
 * Reads from ScriptProperties (admin-configurable), falls back to production.
 *
 * ⚠ `${FRONTEND_URL}/auth/callback` MUST be in Google Cloud Console →
 *   Credentials → OAuth Client ID → Authorized redirect URIs.
 */
const FRONTEND_URL = (function() {
  try {
    const fromProps = PropertiesService.getScriptProperties().getProperty('FRONTEND_URL');
    if (fromProps) return fromProps;
  } catch (e) { /* fall through */ }
  return 'https://3doctor-dashboard.pages.dev';
})();

/**
 * OAUTH_FRONTEND_REDIRECT_URI — full URL for Google OAuth to redirect back to.
 * Composed from FRONTEND_URL + '/auth/callback' route.
 */
const OAUTH_FRONTEND_REDIRECT_URI = FRONTEND_URL + '/auth/callback';

/** Google OAuth endpoints. */
const OAUTH_AUTH_URL    = 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_TOKEN_URL   = 'https://oauth2.googleapis.com/token';
const OAUTH_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';
const TOKENINFO_URL     = 'https://oauth2.googleapis.com/tokeninfo';

/** OAuth scopes — minimal: just email. User sees "App wants to see your email". */
const OAUTH_SCOPES = 'openid email';

/** Session token TTL — how long an OAuth-verified session stays valid. */
const SESSION_TTL_SEC = 3600;  // 1 hour

/** OAuth state parameter TTL — for CSRF protection during OAuth dance. */
const OAUTH_STATE_TTL_SEC = 300;  // 5 min

// ─────────────────────────────────────────────
//  Module Registry — single source of truth
// ─────────────────────────────────────────────
const MODULE_REGISTRY = deepFreeze({
  NCDS: {
    key:        CONFIG.NCDS_META_KEY,
    url:        CONFIG.NCDS_EXPORT_URL,
    payload:    CONFIG.NCDS_EXPORT_PAYLOAD,
    referer:    "rp-export-osm-ncds",
    sheet:      CONFIG.NCDS_SHEET_NAME,
    headerRows: 1,
  },
  CARB: {
    key:        CONFIG.CARB_META_KEY,
    url:        CONFIG.CARB_EXPORT_URL,
    payload:    CONFIG.CARB_EXPORT_PAYLOAD,
    referer:    "rp-export-carb",
    sheet:      CONFIG.CARB_SHEET_NAME,
    headerRows: 1,
  },
  ELDERLY_WAIT: {
    key:        CONFIG.ELDERLY_WAIT_KEY,
    url:        CONFIG.ELDERLY_WAIT_URL,
    payload:    CONFIG.ELDERLY_WAIT_PAYLOAD,
    referer:    "rp_export_elderly",
    sheet:      CONFIG.ELDERLY_WAIT_SHEET,
    headerRows: 1,  // row3=header, row4=empty → data starts row5
  },
  ELDERLY_OK: {
    key:        CONFIG.ELDERLY_OK_KEY,
    url:        CONFIG.ELDERLY_OK_URL,
    payload:    CONFIG.ELDERLY_OK_PAYLOAD,
    referer:    "rp_export_elderly",
    sheet:      CONFIG.ELDERLY_OK_SHEET,
    headerRows: 2,  // row3+row4 = 2-row merged header (9 ด้าน)
  },
});

// Group aliases สำหรับ multi-module fetch (deepFreeze eliminates 6 nested Object.freeze)
const MODULE_GROUPS = deepFreeze({
  NCDS:         ["NCDS"],
  CARB:         ["CARB"],
  ELDERLY_WAIT: ["ELDERLY_WAIT"],
  ELDERLY_OK:   ["ELDERLY_OK"],
  ELDERLY:      ["ELDERLY_WAIT", "ELDERLY_OK"],
  ALL:          ["NCDS", "CARB", "ELDERLY_WAIT", "ELDERLY_OK"],
});

/**
 * validateModuleRegistry() — runtime check ว่าทุก module entry มี required fields ครบ
 * เรียกครั้งเดียวตอน script load — fail fast ถ้า developer ลืม field
 *
 * @return {Array.<string>} empty array ถ้า valid, มี error messages ถ้า invalid
 */
function validateModuleRegistry() {
  const requiredFields = ['key', 'url', 'payload', 'referer', 'sheet', 'headerRows'];
  const errors = [];
  Object.keys(MODULE_REGISTRY).forEach(function(name) {
    const cfg = MODULE_REGISTRY[name];
    requiredFields.forEach(function(field) {
      if (cfg[field] === undefined || cfg[field] === null || cfg[field] === '') {
        errors.push("MODULE_REGISTRY." + name + "." + field + " missing");
      }
    });
  });
  return errors;
}

// Validate ตอน load — log warning ถ้ามีปัญหา (ไม่ throw เพราะทำให้ web app boot fail)
(function validateOnLoad() {
  const errs = validateModuleRegistry();
  if (errs.length > 0) {
    console.warn({step: "validateModuleRegistry", errors: errs});
  }
})();

/**
 * getUnitSource(moduleKey) — Phase 5: returns unit_code mapping config per module.
 *
 * NCDS/CARB have direct `สังกัดหน่วยบริการ` column.
 * ELDERLY sheets use screener name → lookup via screenerUnitMap.
 *
 * @param {string} moduleKey - NCDS | CARB | ELDERLY_WAIT | ELDERLY_OK
 * @return {{type: 'column'|'map', column: string}|null}
 */
function getUnitSource(moduleKey) {
  const map = {
    NCDS:         { type: 'column', column: 'สังกัดหน่วยบริการ' },
    CARB:         { type: 'column', column: 'สังกัดหน่วยบริการ' },
    ELDERLY_WAIT: { type: 'map',    column: 'อสม.รับผิดชอบ' },
    ELDERLY_OK:   { type: 'map',    column: 'ผู้คัดกรอง' },
  };
  return map[moduleKey] || null;
}

/**
 * resolveModules(moduleKey) — แปลง moduleKey → array of module config
 *
 * @param {string} moduleKey — key ใน MODULE_GROUPS (NCDS | CARB | ELDERLY_WAIT | ELDERLY_OK | ELDERLY | ALL)
 * @return {Array.<Object>|null} array ของ module config หรือ null ถ้าไม่ valid
 * @throws {Error} ถ้า moduleKey valid ใน GROUPS แต่บาง key ไม่อยู่ใน REGISTRY (config mismatch)
 */
function resolveModules(moduleKey) {
  const keys = MODULE_GROUPS[moduleKey];
  if (!keys) return null;
  const modules = keys.map(function(k) {
    const cfg = MODULE_REGISTRY[k];
    if (!cfg) {
      throw new Error("CONFIG MISMATCH: '" + k + "' อยู่ใน MODULE_GROUPS['" + moduleKey +
                      "'] แต่ไม่อยู่ใน MODULE_REGISTRY");
    }
    return cfg;
  });
  return modules;
}
