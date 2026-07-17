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
const CONFIG = Object.freeze({
  BASE_URL:   "https://3doctor.hss.moph.go.th",
  LOGIN_PAGE: "https://3doctor.hss.moph.go.th/main/login",
  LOGIN_URL:  "https://3doctor.hss.moph.go.th/main/checkLogin",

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
//  Module Registry — single source of truth
// ─────────────────────────────────────────────
const MODULE_REGISTRY = Object.freeze({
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

// Group aliases สำหรับ multi-module fetch
const MODULE_GROUPS = Object.freeze({
  NCDS:         Object.freeze(["NCDS"]),
  CARB:         Object.freeze(["CARB"]),
  ELDERLY_WAIT: Object.freeze(["ELDERLY_WAIT"]),
  ELDERLY_OK:   Object.freeze(["ELDERLY_OK"]),
  ELDERLY:      Object.freeze(["ELDERLY_WAIT", "ELDERLY_OK"]),
  ALL:          Object.freeze(["NCDS", "CARB", "ELDERLY_WAIT", "ELDERLY_OK"]),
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
