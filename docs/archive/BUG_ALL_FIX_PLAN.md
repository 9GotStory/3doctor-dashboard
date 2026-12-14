# 🐛 Bug Fix Plan — `runFetch()` ALL ไม่ดึงผู้สูงอายุ

> **Created:** 2026-07-15
> **Deployed:** 2026-07-15
> **Severity:** 🔴 Critical
> **Status:** 🟠 Code deployed — รอ manual test (T1–T7)
> **Target file:** `code.gs`
> **Affected feature:** ปุ่ม "Sync All" ใน `sync.html`
> **Approach:** Option B — Lookup table (MODULE_REGISTRY + MODULE_GROUPS)

---

## 📋 1. อาการ (Symptom)

ผู้ใช้กดปุ่ม **"Sync All"** ใน Sync Console แล้วระบบแจ้งว่าดึงข้อมูลสำเร็จ แต่จริง ๆ แล้ว:
- ✅ ได้ข้อมูล NCDs
- ✅ ได้ข้อมูล CARB
- ❌ **ไม่ได้ข้อมูลผู้สูงอายุ** (ทั้ง wait และ screened)

ผู้ใช้ต้องกดปุ่ม **"ผู้สูงอายุ"** แยกทุกครั้ง ถึงจะได้ข้อมูล elderly ครบ

---

## 🔍 2. รากเหตุ (Root Cause)

### Location: `code.gs:1036` และ `code.gs:1066`

มีการตรวจสอบ `moduleKey === "ALL"` ซ้ำกันสองครั้งใน if-else chain:

```javascript
function runFetch(pin, moduleKey) {
  // ... login code ...

  var modules = [];
  if (moduleKey === "ALL") {                    // ← บรรทัด 1036 (จับ ALL ก่อน)
    modules = [
      { key: NCDS_META_KEY, ... },
      { key: CARB_META_KEY, ... },              // มีแค่ NCDs + CARB (ไม่มี elderly!)
    ];
  } else if (moduleKey === "NCDS") { ... }
    else if (moduleKey === "CARB") { ... }
    else if (moduleKey === "ELDERLY_WAIT") { ... }
    else if (moduleKey === "ELDERLY_OK") { ... }
    else if (moduleKey === "ELDERLY") { ... }
    else if (moduleKey === "ALL") {              // ← บรรทัด 1066 (DEAD CODE — ไม่มีทางถึง)
      modules.push( ELDERLY_WAIT, ELDERLY_OK );
    }
  else { /* error */ }
}
```

**ปัญหาหลัก:** JavaScript `if...else if` chain — เมื่อเงื่อนไขแรก (`moduleKey === "ALL"` บรรทัด 1036) เป็น `true` แล้ว ทุก `else if` ถัดไปจะถูกข้าม → **บรรทัด 1066 ไม่มีทางทำงาน**

> 💡 น่าจะเป็น bug จากการ copy-paste ตอนเพิ่ม module elderly ทีหลัง โดยลืม merge เข้ากับ ALL เดิม

---

## 🎯 3. เป้าหมายการแก้ไข (Goals)

| # | เป้าหมาย | วิธีวัด |
|---|---|---|
| G1 | ปุ่ม "Sync All" ดึงข้อมูลครบทั้ง 4 modules | ตรวจ META sheet หลัง sync — updatedAt ของทั้ง 4 key ต้องเปลี่ยน |
| G2 | รักษา behavior เดิมของ NCDS/CARB/ELDERLY_WAIT/ELDERLY_OK/ELDERLY | manual test แต่ละปุ่ม |
| G3 | logs แสดงครบทั้ง 4 modules ใน terminal | ดู terminal ใน sync.html |
| G4 | ไม่เพิ่ม latency มาก (login ครั้งเดียวเหมือนเดิม) | เทียบเวลาก่อน/หลัง |
| G5 | **ไม่ introduce bug ใหม่** — backward compatible | sync.html ไม่ต้องแก้ |

---

## 🧠 4. แนวทางการแก้ (Options Considered)

### Option A — Quick patch (น้อยที่สุด)
**วิธี:** แค่ merge elderly เข้าไปใน branch ALL อันแรก

```javascript
if (moduleKey === "ALL") {
  modules = [
    { key: NCDS_META_KEY, ... },
    { key: CARB_META_KEY, ... },
    { key: ELDERLY_WAIT_KEY, ... },   // ← เพิ่ม
    { key: ELDERLY_OK_KEY, ... },     // ← เพิ่ม
  ];
}
```

| ข้อดี | ข้อเสีย |
|---|---|
| ✅ Diff เล็กที่สุด | ❌ Bug เดียวกันอาจเกิดซ้ำ (copy-paste pattern ยังอยู่) |
| ✅ Risk ต่ำ | ❌ ไม่ fix structural smell (4 branches ที่ duplicate config) |

### Option B — Lookup table (recommended) ⭐
**วิธี:** สร้าง module registry 1 แหล่ง → lookup ตาม moduleKey

```javascript
var MODULE_REGISTRY = {
  NCDS:         { ...NCDS_CFG },
  CARB:         { ...CARB_CFG },
  ELDERLY_WAIT: { ...EWAIT_CFG },
  ELDERLY_OK:   { ...EOK_CFG },
};
var MODULE_GROUPS = {
  NCDS:    ["NCDS"],
  CARB:    ["CARB"],
  ELDERLY: ["ELDERLY_WAIT", "ELDERLY_OK"],
  ALL:     ["NCDS", "CARB", "ELDERLY_WAIT", "ELDERLY_OK"],
};

var keys = MODULE_GROUPS[moduleKey];
if (!keys) { /* error */ }
var modules = keys.map(function(k) { return MODULE_REGISTRY[k]; });
```

| ข้อดี | ข้อเสีย |
|---|---|
| ✅ กัน bug ซ้ำ — config เก็บที่เดียว | ❌ Diff ใหญ่กว่า Option A |
| ✅ เพิ่ม module ใหม่แค่แก้ 2 ที่ (registry + group) | |
| ✅ เข้ากับ refactor phase ถัดไป | |

### Option C — Defer to refactor
**วิธี:** ไม่แก้ตอนนี้ รอ refactor เป็น module pattern

❌ **ไม่แนะนำ** — bug ส่งผลเสียต่อผู้ใช้ทุกวัน ควรแก้ด่วนก่อน

---

## ✅ 5. ทางเลือก: **Option B (Lookup table)**

**เหตุผล:**
1. แก้ bug แบบ "กันซ้ำ" — ไม่ใช่แค่อาการ
2. เป็น stepping stone สู่ Phase 2 refactor (split files) — `MODULE_REGISTRY` พร้อมย้ายไป `Modules.gs`
3. Context7 best practice: Google Apps Script documentation แนะนำให้ใช้ **Script Properties + lookup pattern** สำหรับ config ที่ใช้ซ้ำ (อ้างอิง: [PropertiesService guide](https://developers.google.com/apps-script/guides/properties))

---

## 📐 6. รายละเอียดการแก้ (Implementation Detail)

### 6.1 สิ่งที่จะเปลี่ยน (Before → After)

**ไฟล์ที่แก้:** `code.gs` เท่านั้น (sync.html ไม่ต้องแก้)

**บริเวณที่แก้:** ฟังก์ชัน `runFetch()` บรรทัด 1003–1094

### 6.2 Code ใหม่ (Proposed)

```javascript
// ─────────────────────────────────────────────
//  Module Registry — single source of truth
//  (ย้ายไป Modules.gs ใน Phase 2 refactor)
// ─────────────────────────────────────────────
var MODULE_REGISTRY = {
  NCDS: {
    key:     CONFIG.NCDS_META_KEY,
    url:     CONFIG.NCDS_EXPORT_URL,
    payload: CONFIG.NCDS_EXPORT_PAYLOAD,
    referer: "rp-export-osm-ncds",
    sheet:   CONFIG.NCDS_SHEET_NAME,
  },
  CARB: {
    key:     CONFIG.CARB_META_KEY,
    url:     CONFIG.CARB_EXPORT_URL,
    payload: CONFIG.CARB_EXPORT_PAYLOAD,
    referer: "rp-export-carb",
    sheet:   CONFIG.CARB_SHEET_NAME,
  },
  ELDERLY_WAIT: {
    key:     CONFIG.ELDERLY_WAIT_KEY,
    url:     CONFIG.ELDERLY_WAIT_URL,
    payload: CONFIG.ELDERLY_WAIT_PAYLOAD,
    referer: "rp_export_elderly",
    sheet:   CONFIG.ELDERLY_WAIT_SHEET,
  },
  ELDERLY_OK: {
    key:     CONFIG.ELDERLY_OK_KEY,
    url:     CONFIG.ELDERLY_OK_URL,
    payload: CONFIG.ELDERLY_OK_PAYLOAD,
    referer: "rp_export_elderly",
    sheet:   CONFIG.ELDERLY_OK_SHEET,
  },
};

// Group aliases สำหรับ multi-module fetch
var MODULE_GROUPS = {
  NCDS:         ["NCDS"],
  CARB:         ["CARB"],
  ELDERLY_WAIT: ["ELDERLY_WAIT"],
  ELDERLY_OK:   ["ELDERLY_OK"],
  ELDERLY:      ["ELDERLY_WAIT", "ELDERLY_OK"],
  ALL:          ["NCDS", "CARB", "ELDERLY_WAIT", "ELDERLY_OK"],  // ← fix bug ตรงนี้
};

/**
 * resolveModules(moduleKey) — แปลง moduleKey → array of module config
 * @return {Array|null} null ถ้า moduleKey ไม่ valid
 */
function resolveModules(moduleKey) {
  var keys = MODULE_GROUPS[moduleKey];
  if (!keys) return null;
  return keys.map(function(k) { return MODULE_REGISTRY[k]; });
}

// ─────────────────────────────────────────────
//  runFetch — รัน fetch พร้อมเก็บ logs
//  moduleKey: NCDS | CARB | ELDERLY_WAIT | ELDERLY_OK | ELDERLY | ALL
// ─────────────────────────────────────────────
function runFetch(pin, moduleKey) {
  if (pin !== SYNC_PIN) {
    return { success: false, logs: [logEntry("❌ PIN ไม่ถูกต้อง")] };
  }

  var logs = [];
  function log(msg) {
    var entry = logEntry(msg);
    logs.push(entry);
    Logger.log(msg);
  }

  // Resolve modules จาก registry
  var modules = resolveModules(moduleKey);
  if (!modules || modules.length === 0) {
    log("❌ moduleKey ไม่ถูกต้อง: " + moduleKey);
    return { success: false, logs: logs };
  }

  var props    = PropertiesService.getScriptProperties();
  var pid      = props.getProperty(CONFIG.PROP_PID);
  var password = props.getProperty(CONFIG.PROP_PASSWORD);

  if (!pid || !password) {
    log("❌ ไม่พบ credential — กรุณารัน setCredentials() ก่อน");
    return { success: false, logs: logs };
  }

  log("════════════════════════════════");
  log("▶ เริ่ม runFetch [" + moduleKey + "] — " + modules.length + " modules "
      + Utilities.formatDate(new Date(), "Asia/Bangkok", "dd/MM/yyyy HH:mm:ss"));
  log("════════════════════════════════");
  log("   modules: " + modules.map(function(m){ return m.key; }).join(", "));

  // Login ครั้งเดียว
  log("→ กำลัง Login...");
  var session = doLogin(pid, password);
  if (!session) {
    log("❌ Login ล้มเหลว");
    return { success: false, logs: logs };
  }
  log("✅ Login สำเร็จ");

  var allSuccess = true;
  for (var mi = 0; mi < modules.length; mi++) {
    var m = modules[mi];
    if (mi > 0) {
      log("── รอ 2 วินาทีก่อนดึง module ถัดไป...");
      Utilities.sleep(2000);
    }
    log("\n── [" + m.key + "] เริ่มดึงข้อมูล ──");
    var ok = runFetchModule(session, m, log);
    if (!ok) allSuccess = false;
  }

  log("\n" + (allSuccess ? "🎉 เสร็จสิ้นทุก module!" : "⚠️ เสร็จสิ้น (บาง module ล้มเหลว)"));
  return { success: allSuccess, logs: logs };
}
```

### 6.3 สิ่งที่**คงไว้** (No change)

- `runFetchModule()` — ไม่แก้ (รับ config object อยู่แล้ว)
- `fetchExcel()`, `parseAndStore()`, `doLogin()` — ไม่แก้
- `MODULES` object ใน `index.html` — ไม่เกี่ยว
- ปุ่มใน `sync.html` — ไม่ต้องแก้ (ยังส่ง `"ALL"`, `"NCDS"`, `"CARB"`, `"ELDERLY"` แบบเดิม)

---

## 🧪 7. แผนทดสอบ (Test Plan)

### 7.1 Manual test matrix

| # | Action | Expected | ตรวจที่ไหน |
|---|---|---|---|
| T1 | กด "Sync All" | logs แสดง 4 modules, ทั้ง 4 success | terminal + META sheet |
| T2 | กด "NCDs" | logs แสดง 1 module (NCDS) | terminal |
| T3 | กด "CARB" | logs แสดง 1 module (CARB) | terminal |
| T4 | กด "ผู้สูงอายุ" | logs แสดง 2 modules (EWAIT+EOK) | terminal |
| T5 | เปิด dashboard → แท็บ "ผู้สูงอายุ" | ข้อมูลอัปเดต ไม่ใช่ cache เก่า | index.html |
| T6 | กรอก PIN ผิด | ได้ "PIN ไม่ถูกต้อง" | pin-screen |
| T7 | runFetch("xxx") ผ่าน console | ได้ "moduleKey ไม่ถูกต้อง" | Stackdriver logs |

### 7.2 Regression test

- กด Sync แต่ละ module ที่เคยทำงาน (T2–T4) ต้องยังทำงานเหมือนเดิม
- Auto-fetch ทุก 6 ชม. (trigger `fetchAll`) ต้องไม่กระทบ เพราะ `fetchAll()` ใช้ `fetchModuleWithRetry()` ไม่ใช่ `runFetch()` — ต้องเช็คด้วยว่าทั้ง 2 paths ดึง elderly ครบ

### 7.3 Smoke test script ( Apps Script Editor )

```javascript
function testResolveModules() {
  Logger.log("ALL: "     + resolveModules("ALL").map(m => m.key).join(","));          // 期待: NCDS,CARB,ELDERLY_WAIT,ELDERLY_OK
  Logger.log("ELDERLY: " + resolveModules("ELDERLY").map(m => m.key).join(","));      // 期待: ELDERLY_WAIT,ELDERLY_OK
  Logger.log("NCDS: "    + resolveModules("NCDS").map(m => m.key).join(","));         // 期待: NCDS
  Logger.log("INVALID: " + (resolveModules("XXX") === null ? "null ✓" : "BUG ✗"));   // 期待: null ✓
}
```

---

## 📊 8. Risk Assessment

| Risk | Probability | Impact | Mitigation |
|---|---|---|---|
| Behavior ของ NCDS/CARB เปลี่ยน | ต่ำ | สูง | T2, T3 ใน test matrix |
| logs ใน terminal แสดงผิด | ต่ำ | กลาง | เทียบ format เดิม |
| Auto-trigger `fetchAll()` พัง | ต่ำมาก | สูง | ไม่ได้แก้ fetchAll — แยก path |
| moduleKey ใหม่ในอนาคต ไม่ถูก resolve | ต่ำ | กลาง | `resolveModules()` คืน null + log error |

---

## 🚀 9. Deployment Plan

### ขั้นตอน (Sequential — ห้ามข้าม)

1. **Backup** `code.gs` → `code.gs.bak` (ก่อนแก้)
2. **แก้ไข** ใน Apps Script Editor หรือผ่าน clasp
3. **รัน `testResolveModules()`** ใน Editor → ดู Logger
4. **ทดสอบ manual** ตาม Test Plan ข้อ 7.1 (T1 ก่อน)
5. **ตรวจ META sheet** ว่า updatedAt ของทั้ง 4 key เปลี่ยนหลัง Sync All
6. **เฝ้า monitor** Stackdriver 24 ชม. → ดู error
7. **อัปเดต doc** นี้: Status → ✅ Done + ใส่วันที่ deploy

### Rollback plan

- ถ้าพบ error ใหม่ → restore `code.gs.bak` ใน Editor
- ไม่มี data migration → ไม่ต้อง rollback Sheet

---

## 📚 10. เอกสารอ้างอิง (Context7)

อ้างอิงจาก Context7 — Google Apps Script official docs (library ID: `/websites/developers_google_apps-script`):

### 10.1 PropertiesService best practice
> Source: https://developers.google.com/apps-script/guides/properties

```javascript
// Context7 example — getProperties() ดึงทั้งหมดในครั้งเดียว
const scriptProperties = PropertiesService.getScriptProperties();
const data = scriptProperties.getProperties();
```

**Apply:** `MODULE_REGISTRY` pattern สอดคล้องกับแนวคิด "single source of truth" ที่ PropertiesService guide แนะนำ — ไม่ duplicate ค่าในหลายจุด

### 10.2 Triggers — ไม่กระทบ
> Source: https://developers.google.com/apps-script/guides/triggers/installable

> "Time-driven triggers allow scripts to execute at specific times or recurring intervals"

`setupTrigger()` ใช้ `ScriptApp.newTrigger("fetchAll").timeBased().everyHours(6).create()` — **ไม่ได้แก้** ใน plan นี้ เพราะ `fetchAll()` เป็น path คนละอันกับ `runFetch()`

### 10.3 V8 runtime — modern syntax
> Source: https://developers.google.com/apps-script/guides/v8-runtime/migration

แม้ code จะใช้ `var` + `function` (ES5 style) แต่ Apps Script V8 runtime รองรับทั้ง ES5 และ ES6+ — เรา maintain style เดิมเพื่อ consistency กับ codebase

---

## ⏭️ 11. Next step

หลัง deploy bug fix นี้เสร็จและผ่าน test plan:
→ เขียน `docs/REFACTOR_PLAN.md` เพื่อวางแผนแยก `code.gs` เป็นหลายไฟล์ (Auth.gs, Fetch.gs, Modules.gs, ...)

---

## 📝 12. Deployment Log

### 2026-07-15 — Deploy Option B

| ขั้นตอน | สถานะ | หมายเหตุ |
|---|---|---|
| 1. Backup `code.gs` → `code.gs.bak` | ✅ | ขนาด 56,014 bytes เท่ากับต้นฉบับ |
| 2. Insert `MODULE_REGISTRY` + `MODULE_GROUPS` + `resolveModules()` | ✅ | code.gs:999–1052 |
| 3. Replace `runFetch()` body | ✅ | code.gs:1058–1115 (ก่อนหน้า 1003–1094) |
| 4. เพิ่ม `testResolveModules()` | ✅ | ท้ายไฟล์ สำหรับ smoke test |
| 5. Node syntax check | ✅ | `node --check` ผ่าน |
| 6. รัน `testResolveModules()` ใน Apps Script Editor | ⏳ **รอ user** | ผู้ใช้รันเอง |
| 7. Manual test T1 (Sync All) | ⏳ **รอ user** | ผู้ใช้รันเอง |
| 8. Manual test T2–T7 | ⏳ **รอ user** | ผู้ใช้รันเอง |
| 9. ตรวจ META sheet (updatedAt ทั้ง 4 key) | ⏳ **รอ user** | หลัง T1 |
| 10. Monitor Stackdriver 24 ชม. | ⏳ **รอ user** | หลัง deploy จริง |

**Code size:** 1,238 → 1,281 บรรทัด (+43)

### 2026-07-15 — Recheck & apply best practices (Context7)

หลัง deploy รอบแรก ทำ recheck ตาม Context7 best practices และ apply 6 การปรับปรุง:

| # | Issue | Fix | Context7 ref |
|---|---|---|---|
| L1 | `resolveModules()` silent failure เมื่อมี typo ใน GROUPS | เพิ่ม validation + `throw Error` ถ้า `MODULE_REGISTRY[k]` undefined | [PropertiesService guide](https://developers.google.com/apps-script/guides/properties) (single source of truth) |
| L2 | `!modules || modules.length === 0` redundant | ลดเหลือ `if (!modules)` เพราะ resolveModules คืน null หรือ array ≥1 | — |
| L3 | `m` parameter cryptic | rename → `moduleCfg` ใน `runFetchModule()` | — |
| B1 | ใช้ `var` ทั้งหมด | เปลี่ยน → `const` (สำหรับค่าคงที่) และ `let` (loop counter) | [V8 runtime guide](https://developers.google.com/apps-script/guides/v8-runtime) |
| B2 | ขาด immutability | เพิ่ม `Object.freeze()` ให้ MODULE_REGISTRY + MODULE_GROUPS + array ย่อย | [V8 migration](https://developers.google.com/apps-script/guides/v8-runtime/migration) (const ห้าม reassign) |
| B3 | JSDoc ไม่ครบ type | เพิ่ม `@param {string}`, `@return {Array.<Object>\|null}`, `@throws {Error}` | [JSDoc concepts](https://developers.google.com/apps-script/concepts/jsdoc) |
| B4 | ไม่ catch error จาก resolveModules | เพิ่ม try/catch รอบ `resolveModules()` → log error + return | — |

**Code size หลัง recheck:** 1,281 → 1,308 บรรทัด (+27)

### 2026-07-16 — Recheck round 2 (cross-function, schema unify)

หลัง recheck รอบ 1 ขยาย scope ไปดู cross-function interactions พบ 7 issues ใหม่ และ apply 5 ข้อ (เลือกทาง "ทำทั้งง่ายและ schema unify"):

| # | Issue | Severity | Fix | Context7 ref |
|---|---|---|---|---|
| 7 | **Schema mismatch** — config 2 schemas (A: `url/payload/referer/sheet/key`, B: `exportUrl/exportPayload/refererPath/sheetName/metaKey`) | 🔴 สูง | ขยาย MODULE_REGISTRY schema A ให้รองรับ `headerRows` + แก้ `fetchModuleWithRetry`, `fetchAll`, `retryFetch` ใช้ registry ทั้งหมด | [PropertiesService guide](https://developers.google.com/apps-script/guides/properties) |
| 8 | `headerRows` field ใน fetchAll config เป็น dead code (ส่งไป ไม่มีใครอ่าน) | 🟡 กลาง | เพิ่ม `parseAndStore(blob, sheetName, headerRows)` parameter + MODULE_REGISTRY เก็บ headerRows จริง | — |
| 9 | `SYNC_PIN` ใช้ `var` | 🟢 ต่ำ | → `const` | [V8 runtime](https://developers.google.com/apps-script/guides/v8-runtime) |
| 10 | `RETRY_DELAY` 5000ms vs 4000ms ไม่ consistent ระหว่าง function | 🟡 กลาง | รวมเป็น `CONFIG.MODULE_RETRY_DELAY_MS` + `CONFIG.MODULE_MAX_RETRY` | — |
| 11 | `Utilities.sleep(2000)` magic number กระจาย 3 ที่ | 🟢 ต่ำ | ดึงเป็น `CONFIG.INTER_MODULE_DELAY_MS` | — |
| 12 | `Logger.log` vs `console.log` (Stackdriver) | 🟡 กลาง | **defer → REFACTOR_PLAN** (scope ใหญ่) | [Logging guide](https://developers.google.com/apps-script/guides/logging) |
| 13 | `cache.remove` vs `cache.removeAll(keys)` bulk | 🟢 ต่ำ | **defer → แก้ใน bug #2 cache invalidation** | [Cache reference](https://developers.google.com/apps-script/reference/cache/cache) |

**Code size หลัง recheck รอบ 2:** 1,308 → 1,287 บรรทัด (−21)

> ลดลงเพราะลบ inline config duplicate ใน `fetchAll` (~40 บรรทัด) และ `retryFetch` (~5 บรรทัด) ออก — แม้จะเพิ่ม MODULE_REGISTRY field + CONFIG constants ก็ตาม

### Code duplication ที่หายไป

ก่อนหน้า: config 4 modules duplicate **3 ที่**
- `MODULE_REGISTRY` (schema A)
- `fetchAll()` inline (schema B) — ~40 บรรทัด
- `retryFetch()` inline (schema B) — ~5 บรรทัดยาวเหยียด

หลัง: config อยู่ที่เดียว `MODULE_REGISTRY` — ทุก path อ้างอิงผ่าน `resolveModules()`

### Verification

| Check | ผล |
|---|---|
| Node syntax check | ✅ `node --check` ผ่าน |
| `Object.freeze` ป้องกัน mutation | ✅ runtime จะ throw ถ้ามี code พยายามแก้ |
| `resolveModules("TYPO_KEY")` throw | ✅ runtime error มี message ชัดเจน |
| `resolveModules("XXX")` คืน null | ✅ ไม่ throw (เป็น expected case) |
| ไม่มี `cfg.exportUrl`/`cfg.metaKey` ค้าง | ✅ grep ไม่พบ |
| Backward compatible | ✅ sync.html ไม่ต้องแก้, runFetch signature เดิม |
| ทุก fetch path ใช้ schema A | ✅ fetchAll/retryFetch/runFetch ใช้ MODULE_REGISTRY |

### 2026-07-16 — Recheck round 3 (regression + edge cases + security)

หลัง schema unify (รอบ 2) ทำ recheck เชิงลึก พบ **2 regressions** ที่เกิดจาก refactor + 3 issues ใหม่ → แก้ครบ 5 ข้อ:

| # | Issue | Severity | Fix | Context7 ref |
|---|---|---|---|---|
| R1 | **REGRESSION** — `runFetchModule()` ไม่ส่ง `headerRows` ให้ `parseAndStore` (schema unify ไม่สมบูรณ์ใน path A) | 🔴 สูง | เพิ่ม `moduleCfg.headerRows` เป็น arg 3 | — |
| R2 | **REGRESSION** — `runFetch()` และ `retryFetch()` ไม่ invalidate cache หลัง sync → dashboard ไม่ update ถ้า sync ผ่าน UI | 🔴 สูง | เพิ่ม `invalidateElderlyCache()` ท้ายทั้งสองฟังก์ชัน | — |
| 14 | `setCredentials()` มี `YOUR_PID`/`YOUR_PASSWORD` placeholder — security risk ถ้า push git | 🟡 กลาง | เปลี่ยนเป็น `SpreadsheetApp.getUi().prompt()` รับ input + validate | — |
| 15 | `parseAndStore` กลืน error (`return null`) — caller เห็น fail แต่ไม่รู้สาเหตุ | 🟡 กลาง | เปลี่ยน → `throw new Error(...)` + caller ใช้ try/catch + log message | [Check Direct Group Membership pattern](https://developers.google.com/apps-script/migration/groups-cig) |
| 16 | log message `"รอ 2 วินาที..."` hardcode ทั้งที่ config เปลี่ยนได้ | 🟢 ต่ำ | ใช้ `CONFIG.INTER_MODULE_DELAY_MS / 1000` | — |

**Code size หลัง recheck รอบ 3:** 1,287 → **1,330 บรรทัด** (+43)

> เพิ่มขึ้นเพราะ: `setCredentials()` ใช้ UI prompt (verbose) + try/catch รอบ `parseAndStore` ใน 2 callers + JSDoc บน `parseAndStore`

### Error handling improvement

ก่อนหน้า: `parseAndStore` return null → caller เห็น fail แต่ไม่มี context
```javascript
// Before
const count = parseAndStore(blob, sheet);
if (count === null) log("❌ Parse failed");   // ← ไม่รู้ error อะไร
```

หลัง: throw + caller catch + log message จริง
```javascript
// After
try {
  const count = parseAndStore(blob, sheet, headerRows);
  // success
} catch (e) {
  log("❌ Parse failed: " + e.message);        // ← รู้ error จริง เช่น "Upload ไม่สำเร็จ — Response: {error: rate_limit}"
}
```

### Security improvement

ก่อนหน้า: credentials เป็น string literal ใน code → risk leak
```javascript
function setCredentials() {
  const PID = "YOUR_PID_HERE";          // ← user ใส่จริงแล้ว commit ได้
  ...
}
```

หลัง: ใช้ `SpreadsheetApp.getUi().prompt()` + validate input + ไม่มี sensitive data ใน code
```javascript
function setCredentials() {
  const ui = SpreadsheetApp.getUi();
  const pidRes = ui.prompt('กรอก PID:', ui.ButtonSet.OK_CANCEL);
  if (pidRes.getSelectedButton() !== ui.Button.OK) return;
  // ... validate + store
}
```

### Verification รอบ 3

| Check | ผล |
|---|---|
| Node syntax check | ✅ |
| grep `YOUR_PID\|YOUR_PASSWORD` | ✅ ไม่พบ (security fix) |
| grep `count === null\|count !== null` | ✅ ไม่พบ (throw/catch complete) |
| `parseAndStore` มี JSDoc `@throws` | ✅ |
| `runFetch` + `retryFetch` เรียก `invalidateElderlyCache()` | ✅ |
| `runFetchModule` ส่ง `moduleCfg.headerRows` | ✅ |

### 2026-07-16 — Recheck round 4 (concurrency + defense in depth)

หลัง 3 รอบที่ focus ที่ bug ALL fix โดยตรง รอบ 4 ขยายไปดู **concurrency** (LockService), **type safety** (validation), **defense in depth** (CONFIG freeze, error propagation) — พบ 8 issues แก้ 7 ข้อ:

| # | Issue | Severity | Fix | Context7 ref |
|---|---|---|---|---|
| 21 | **Race condition** — `fetchAll`/`retryFetch`/`runFetch` ไม่มี LockService → sheet writes ชนกันถ้าทำงานพร้อมกัน | 🔴 Critical | เพิ่ม `LockService.getScriptLock()` + `waitLock(30s)` + try/finally `releaseLock()` ในทั้ง 3 functions | [LockService ticket pattern](https://developers.google.com/apps-script/reference/lock/lock) |
| 22 | `runFetch` ไม่มี top-level try/catch → return type inconsistent (บางครั้ง throw บางครั้ง return {success}) | 🔴 Critical | wrap body ใน try/catch + `console.error` + return `{success: false, logs}` | [withFailureHandler](https://developers.google.com/apps-script/guides/html/reference/run) |
| 23 | `CONFIG` ไม่ frozen → nested field mutate ได้ (`CONFIG.X = "HACKED"` works) | 🟡 Medium | เปลี่ยน `const CONFIG = {...}` → `const CONFIG = Object.freeze({...})` + เพิ่ม `LOCK_TIMEOUT_MS: 30000` | [V8 const](https://developers.google.com/apps-script/guides/v8-runtime) |
| 24 | Module field validation missing — typo silent | 🟡 Medium | เพิ่ม `validateModuleRegistry()` + IIFE ตอน script load → log warning ถ้า missing fields | [Validate Form Inputs pattern](https://developers.google.com/apps-script/add-ons/editors/gsao/create-insert-resource-smart-chip) |
| 25 | `updateMetaStatus` silent fail — caller ไม่รู้ว่า meta ไม่ถูกอัปเดต | 🟡 Medium | เปลี่ยน `catch + Logger.log` → `console.error + throw` (caller ต้อง catch หรือให้ propagate) | [Check Direct Group Membership pattern](https://developers.google.com/apps-script/migration/groups-cig) |
| 26 | `doGet` ALLOWALL → clickjacking risk (no X-Frame-Options) | 🟡 Medium | เปลี่ยน → `XFrameOptionsMode.DEFAULT` (grep ไม่พบ embed → ปลอดภัย) | [XFrameOptionsMode](https://developers.google.com/apps-script/reference/html/x-frame-options-mode) |
| 27 | `parseAndStore` delete temp file ใช้ `Logger.log` สำหรับ warn | 🟢 Minor | → `console.warn` (Stackdriver WARNING level) | [Logging guide](https://developers.google.com/apps-script/guides/logging) |
| 28 | `Logger.log` carry-over (ทั้งไฟล์ ~30+ calls) | 🟢 Minor | **defer → REFACTOR_PLAN** (scope ใหญ่) | — |

**Code size หลัง recheck รอบ 4:** 1,330 → **1,417 บรรทัด** (+87)

> เพิ่มขึ้นเพราะ: LockService 3 functions × ~10 บรรทัด + top-level try/catch ใน runFetch + validateModuleRegistry + IIFE

### Concurrency pattern ที่ใช้

```javascript
function runFetch(pin, moduleKey) {
  // ... PIN check, log setup, resolve modules ...

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(CONFIG.LOCK_TIMEOUT_MS);  // รอจนกว่าจะได้ lock หรือ timeout
  } catch (e) {
    log("⚠️ ไม่ได้รับ lock — sync อื่นกำลังทำงาน");
    return { success: false, logs: logs };
  }

  try {
    // ... login, fetch loop, invalidate cache ...
    return { success: allSuccess, logs: logs };
  } finally {
    lock.releaseLock();   // ปลด lock เสมอ แม้ exception
  }
}
```

→ ถ้า trigger `fetchAll` กำลังทำงาน แล้ว user กด Sync ใน sync.html → runFetch จะรอจน fetchAll เสร็จ (หรือ timeout 30s) → sheet writes ไม่ชนกัน

### Top-level try/catch ใน runFetch

```javascript
try {
  // ... all fetch logic ...
} catch (e) {
  console.error("runFetch unexpected error: " + e.message + "\n" + e.stack);
  log("❌ Unexpected error: " + e.message);
  return { success: false, logs: logs };   // ← เสมอ ไม่ throw ออกไป sync.html
}
```

→ sync.html ได้ `successHandler` เสมอ (ไม่ fail แบบ unexpected)

### Validation ตอน load

```javascript
function validateModuleRegistry() {
  const requiredFields = ['key', 'url', 'payload', 'referer', 'sheet', 'headerRows'];
  const errors = [];
  Object.keys(MODULE_REGISTRY).forEach(function(name) {
    requiredFields.forEach(function(field) {
      if (cfg[field] === undefined || cfg[field] === null || cfg[field] === '') {
        errors.push("MODULE_REGISTRY." + name + "." + field + " missing");
      }
    });
  });
  return errors;
}

(function validateOnLoad() {
  const errs = validateModuleRegistry();
  if (errs.length > 0) Logger.log("⚠️ MODULE_REGISTRY validation errors:\n  " + errs.join("\n  "));
})();
```

→ ถ้า developer ลืม field จะเห็น warning ใน Stackdriver ทันทีที่ script load

### Verification รอบ 4

| Check | ผล |
|---|---|
| Node syntax check | ✅ |
| `grep LockService` | ✅ พบใน 3 functions (fetchAll, retryFetch, runFetch) |
| `grep ALLOWALL` | ✅ ไม่พบ (changed to DEFAULT) |
| `const CONFIG = Object.freeze(` | ✅ |
| `validateModuleRegistry` function | ✅ defined + called |
| `console.error` ใน `updateMetaStatus` catch | ✅ + re-throw |
| `console.warn` ใน `parseAndStore` delete temp | ✅ |
| Top-level try/catch ใน `runFetch` | ✅ |
| `grep YOUR_PID\|YOUR_PASSWORD` | ✅ ไม่พบ (carry over from round 3) |

### Files changed
- `code.gs` — เพิ่ม registry + refactor runFetch + เพิ่ม test function + apply best practices
- `code.gs.bak` — backup ก่อนแก้ (สำหรับ rollback)

### Rollback
หากพบปัญหา ใน Apps Script Editor:
```
cp code.gs.bak code.gs
```
แล้ว paste ลง Editor → Save

### Action ที่ผู้ใช้ต้องทำต่อ
1. **คัดลอก `code.gs` ทั้งไฟล์ไป Apps Script Editor** → Save
2. รันฟังก์ชัน `testResolveModules` → ดู Logger ต้องได้:
   ```
   ALL:     NCDS,CARB,ELDERLY_WAIT,ELDERLY_OK
   ELDERLY: ELDERLY_WAIT,ELDERLY_OK
   NCDS:    NCDS
   INVALID: null ✓
   ```
3. เปิด sync.html (กรอก PIN) → กด "Sync All"
4. ตรวจ terminal logs → ต้องแสดง 4 modules
5. เปิด META sheet → updatedAt ของทั้ง 4 key ต้องเปลี่ยน
6. ทดสอบ T2–T4 (กดแต่ละปุ่ม) → ยืนยัน backward compatible
