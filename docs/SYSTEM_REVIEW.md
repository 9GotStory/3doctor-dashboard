# System Review — 3Doctor Dashboard (สสอ.สอง)

> **Review date:** 2026-07-15
> **Reviewer:** Claude Code (automated)
> **Scope:** `code.gs`, `index.html`, `sync.html`
> **Version reviewed:** 4.0.0

---

## 📌 ภาพรวมระบบ

เป็น **Google Apps Script Web App** (v4.0.0) สำหรับสำนักงานสาธารณสุขอำเภอสอง จังหวัดแพร่ ทำหน้าที่ดึงข้อมูลจาก `3doctor.hss.moph.go.th` (ระบบกระทรวงสาธารณสุข) มาแสดงผลเป็น Dashboard

| ส่วนประกอบ | ไฟล์ | ขนาด |
|---|---|---|
| Backend (Apps Script) | `code.gs` | 1,238 บรรทัด |
| Dashboard สาธารณะ | `index.html` | 2,367 บรรทัด |
| Sync Console (PIN) | `sync.html` | 1,042 บรรทัด |

**4 Modules:**
- **NCDs** — ต่อสู้โรค NCDs (6 บทบาท)
- **CARB** — ชวนนับคาร์บ (2 บทบาท)
- **ELDERLY_WAIT** — ผู้สูงอายุรอคัดกรอง
- **ELDERLY_OK** — ผู้สูงอายุผลคัดกรอง (9 ด้าน)

**Data Flow:**
```
Apps Script (fetchAll/6h trigger)
  → doLogin (csrf + ci_session cookie)
  → fetchExcel (POST → JSON path → GET Excel binary)
  → parseAndStore (multipart upload → Drive convert → read → Sheet)
  → META sheet (updatedAt, lastStatus, lastRun)
  → CacheService (10 นาที)
  → google.script.run → Client (index.html)
  → Chart.js + Tailwind v4
```

---

## 1. 🐛 Bug & Correctness

### 🔴 Critical (ต้องแก้ทันที)

#### Bug 1: `runFetch()` ALL ไม่ดึงผู้สูงอายุ
**Location:** `code.gs:1036` vs `code.gs:1066`

```javascript
// บรรทัด 1036 — ทำงานเสมอเมื่อ moduleKey === "ALL"
if (moduleKey === "ALL") {
  modules = [ { NCDs... }, { CARB...} ];   // ไม่มี elderly
}
// ... else if (moduleKey === "ELDERLY_WAIT") ...
// ... else if (moduleKey === "ELDERLY_OK") ...
// ... else if (moduleKey === "ELDERLY") ...
else if (moduleKey === "ALL") {              // ← บรรทัด 1066 DEAD CODE
  modules.push( { ELDERLY_WAIT... }, { ELDERLY_OK... } );
}
```

**ผลกระทบ:** ปุ่ม "Sync All" ใน `sync.html` ไม่มีทางดึงข้อมูลผู้สูงอายุ — ผู้ใช้ต้องกดปุ่ม "ผู้สูงอายุ" แยกทุกครั้ง

> 📄 ดูแผนแก้ไขใน `BUG_ALL_FIX_PLAN.md`

#### Bug 2: Cache invalidation ไม่ครบ
**Location:** `code.gs:431` (`invalidateElderlyCache`)

```javascript
function invalidateElderlyCache() {
  var cache = CacheService.getScriptCache();
  cache.remove('elderlyJson');
  // ไม่ได้ลบ eScr_* (screened pagination ที่ cache 5 นาที)
}
```

**ผลกระทบ:** หลัง sync ข้อมูลใหม่ ผู้ใช้อาจยังเห็นข้อมูลเก่าในหน้า "คัดกรองแล้ว" จนครบ 5 นาที

#### Bug 3: XSS risk ใน index.html
ใช้ `${r["ตำบล"]}`, `${r["ชื่อ-นามสกุล"]}` ลง `innerHTML` โดยไม่ escape HTML

**Risk:** ต่ำ (data source คือ 3Doctor ที่น่าเชื่อถือ) แต่ถ้ามี contamination จะถูก execute

### 🟡 Medium

- `getElderlyJson()` อ่าน `meta.getDataRange()` ซ้ำ 2 รอบ (ใน `getMetaTs` + `getMetaStatus`)
- `cancelRetry()` ลบ trigger ID property แต่ `setupTrigger()` ลบแค่ trigger ที่ match ชื่อ handler — orphan trigger อาจตกหล่น
- `Utilities.sleep(1500)` hardcoded ก่อน GET file — ควรเปลี่ยนเป็น polling/retry ที่ตรวจ response จริง
- `formatBirthYear()` สมมติปี < 2400 = CE — fragile ถ้าเจอข้อมูลผิดปกติ
- `parseAndStore()` สร้าง temp file ใน Drive แล้ว DELETE — ถ้า DELETE ล้มเหลว จะมี temp files สะสมใน Drive (quota)
- regex หา `csrf_token` อาจ match ผิดถ้า HTML structure เปลี่ยน

---

## 2. 🔐 Security & Privacy (PDPA)

| ประเด็น | ระดับ | รายละเอียด |
|---|---|---|
| **PIN "9999" hardcoded** | 🔴 สูง | ไม่ใช่ secret จริง, brute force 4 หลัก = 10,000 ค่า, ไม่มี rate limit |
| **Credentials ใน ScriptProperties** | 🟢 ดี | เก็บฝั่ง server, encrypted โดย Google |
| **`setCredentials()` placeholder ใน code** | 🟡 กลาง | ถ้า push ขึ้น repo อาจ leak — ควรรับผ่าน prompt/UI |
| **`maskName()` ฝั่ง server** | 🟢 ดี | แต่ wait list ยังแสดงชื่อเต็ม + หมู่ที่ (PII ระดับสูง) |
| **No HTTPS enforcement** | 🟢 ต่ำ | Apps Script บังคับ HTTPS อยู่แล้ว |
| **No audit log** | 🟡 กลาง | ไม่มี record ว่าใครเข้า sync, ดึงข้อมูลเมื่อไหร่ |
| **PDPA notice** | 🟢 ดีมาก | มี modal อธิบาย base กฎหมาย (ม.24, ม.26) + สิทธิเจ้าของข้อมูล + ระยะเก็บ 1 ปี |

**คำแนะนำ PDPA:**
- ควร log access ทุกครั้ง (audit trail) — ใครเปิด dashboard / sync เมื่อไหร่
- พิจารณา mask ชื่อ wait list ในระดับ "พ***ี" เหมือน screened
- ควรมี consent banner นอกเหนือจาก privacy notice

---

## 3. 🏗️ Architecture

### จุดแข็ง
- ✅ **Login-once ดึงหลาย module** — ลด auth round-trip
- ✅ **Retry หลายชั้น**: in-call retry (2×) + scheduled trigger retry (5× @ 10 นาที)
- ✅ **Fallback to old data**: ถ้า fetch fail ใช้ข้อมูลเก่าจาก Sheet
- ✅ **CacheService ลด latency** (elderlyJson HIT ~6s vs MISS ~8s+)
- ✅ **Server-side pagination** สำหรับ elderly screened (ลด payload)
- ✅ **แยกหน้า sync ออกจาก dashboard** (least privilege)

### จุดอ่อน
- ❌ **Single-file monolith** `code.gs` 1,238 บรรทัด — ผสม auth, fetch, parse, sheet, cache, API, retry, setup
- ❌ **Spreadsheet ใช้เป็น DB** — no schema, no transactions, no concurrent-write safety
- ❌ **ไม่มี version control** — โฟลเดอร์ปกติ ไม่ใช่ git repo (rollback ไม่ได้)
- ❌ **ไม่มี test suite** — มีแค่ `testApi()`, `testLogin()` รัน manual
- ❌ **Tight coupling** Sheet structure ↔ code (hardcode header names ภาษาไทย)
- ❌ **Tailwind v4 browser CDN** — production ควรใช้ build-time CSS
- ❌ **No env separation** — dev/staging/prod ใช้ config ชุดเดียว

---

## 4. ⚡ Performance

| จุด | สถานะ | หมายเหตุ |
|---|---|---|
| CacheService สำหรับ elderlyJson | 🟢 | 10 นาที TTL |
| Server-side pagination screened | 🟢 | 50/page, cache key รวม filter |
| Read all sheet in 1 call | 🟢 | ใช้ `getRange` spanning columns |
| META sheet scan O(n) × multiple | 🟡 | read ซ้ำใน getMetaTs/Status/getMetaValue |
| `clearContents()` + write ทุก sync | 🟡 | Sheet ใหญ่จะช้า — ควร diff + patch |
| Drive API temp file | 🟡 | สร้าง/ลบทุกครั้ง — ใช้ quota ฟรี |
| Client: NCDs โหลดทั้งหมด | 🟡 | OK สำหรับ ~2,000 records แต่ไม่ scalable |
| Lucide + Chart.js + Tailwind 3 CDNs | 🟡 | render blocking |
| Debounce search 300ms | 🟢 | ดี |

---

## 5. 🎨 UI/UX & Design

### จุดแข็ง
- ✅ **Mobile-first** + responsive + bottom nav
- ✅ **Skeleton loaders** ตอนโหลด
- ✅ **Stagger animations** + fadeUp
- ✅ **PDPA modal สวย ครบองค์ประกอบ**
- ✅ **Stale data indicator** (badge ส้มถ้าข้อมูลเก่า > 24 ชม.)
- ✅ **CSV export** สำหรับ อสม. modules
- ✅ **Terminal-style sync console** มี personality + animate logs

### จุดอ่อน
- ⚠️ **Inconsistent theme**: dashboard โทนสว่าง (#0d5c63), sync โทนมืด GitHub
- ⚠️ **Inline `onclick` handlers กระจาย** — ผสมกับ addEventListener
- ⚠️ **DASHBOARD_TEMPLATE เป็น string ยาว 90 บรรทัด** — hard to maintain
- ⚠️ **No dark mode** ใน dashboard
- ⚠️ **Bottom nav ทับตาราง** ในมือถือ (pb-24 ช่วยแต่ไม่พอ)
- ⚠️ **No keyboard shortcuts / accessibility audit**
- ⚠️ **ปุ่ม Clear terminal** ไม่ค่อยเหมาะ — ควรเป็น "Copy logs" + "Download logs" ด้วย

---

## 6. 📊 Observability & Operations

| ด้าน | สถานะ | gap |
|---|---|---|
| Logging | 🟡 Logger.log | หายใน 7 วัน, ไม่ searchable |
| Monitoring | ❌ | ไม่รู้ถ้า sync fail ติดต่อกันหลายรอบ |
| Alerting | ❌ | ไม่มี LINE/email notify เมื่อ retry หมด |
| Audit trail | ❌ | ไม่ record การเข้าถึงข้อมูล PII |
| Backup | ❌ | Sheet เดียว ถ้าลบหายหมด |
| Health check | ❌ | ไม่มี endpoint ตรวจสุขภาพระบบ |
| Error tracking | ❌ | ดู error ได้แค่ใน Stackdriver (manual) |

---

## 7. 🛠️ แนวทางพัฒนาต่อยอด (Best Practice Roadmap)

### Phase 1 — แก้ด่วน (1–2 วัน)
1. **แก้ bug `runFetch()` ALL** — รวม elderly ใน ALL → `BUG_ALL_FIX_PLAN.md`
2. **`invalidateElderlyCache()`** ลบ `eScr_*` ด้วย (หรือใช้ version key)
3. **Escape HTML** ทุก dynamic value: สร้าง `esc()` helper
4. **ย้าย PIN** ไป ScriptProperties + ค่าถูก hash (SHA-256)
5. **เพิ่ม rate limit** sync (max N ครั้ง/ชม.)
6. **Audit log**: บันทึก sync trigger ทุกครั้งลง sheet `AUDIT_LOG`

### Phase 2 — Architecture refactor (1–2 สัปดาห์)
1. **สร้าง git repo** + `.claspirc` + clasp CLI เพื่อ deploy จาก local
2. **แบ่งไฟล์**: `Auth.gs`, `Fetch.gs`, `Parse.gs`, `Sheet.gs`, `Cache.gs`, `Api.gs`, `Retry.gs`
3. **Config เป็น JSON แยกไฟล์** + env (dev/prod)
4. **Unit tests** ด้วย gas-local หรือ clasp test
5. **Migrate logging ไป Stackdriver** แบบ structured
6. **Schema validation** ตอนเขียน Sheet

### Phase 3 — Production hardening (2–4 สัปดาห์)
1. **Alerting**: LINE Notify / Email ถ้า retry หมด, sync fail ติดต่อกัน 3 รอบ
2. **Health check endpoint**: `?page=health` → JSON status
3. **Backup**: Apps Script trigger สำรอง Sheet → Drive weekly
4. **Production Tailwind build** + ลด CDN dependencies
5. **PWA**: service worker + offline cache + manifest
6. **Diff-update Sheet** แทน clear+write (ลด write quota)
7. **Migrate ข้อมูลใหญ่** ไป Firestore หรือ BigQuery ถ้าเกิน 100k rows

### Phase 4 — UX/feature (ต่อเนื่อง)
1. **รวม theme** dashboard + sync console
2. **Dark mode toggle** ใน dashboard
3. **Date range filter** + historical comparison
4. **Map view** (ตำบล + geolocation)
5. **Export PDF report** รายเดือน
6. **Multi-user roles**: admin (sync) vs viewer (dashboard)
7. **Notification center**: เตือน อสม. ที่ครบ/ไม่ครบเกณฑ์
8. **API rate limit display** ใน sync console

---

## 8. 📈 คะแนนสรุปรายด้าน

| ด้าน | คะแนน | หมายเหตุ |
|---|---|---|
| Functionality | 🟢🟢🟢🟢⚪ 4/5 | ทำงานครบ มี bug ALL + cache invalidation |
| Code Quality | 🟢🟢🟢⚪⚪ 3/5 | readable แต่ monolith + ไม่มี tests |
| Security/PDPA | 🟢🟢🟢⚪⚪ 3/5 | PDPA notice ดี แต่ PIN อ่อน + no audit |
| Performance | 🟢🟢🟢🟢⚪ 4/5 | cache + pagination ดี มีช่อง optimize |
| Observability | 🟢🟢⚪⚪⚪ 2/5 | Logger เท่านั้น ไม่มี alert/audit |
| UX/UI | 🟢🟢🟢🟢⚪ 4/5 | สวย responsive แต่ theme ไม่กลมกลืน |
| Scalability | 🟢🟢🟢⚪⚪ 3/5 | Sheet-as-DB จะตันถ้า data โต |

**Overall: 🟢🟢🟢🟢⚪ 3.3/5** — เป็นระบบที่ทำงานได้จริง ออกแบบ UI ดี แต่มี debt ด้าน architecture, monitoring และ security hardening ที่ควรปรับก่อนขยายขนาด

---

## 🎯 ลำดับความสำคัญ Top 5 (ควรทำก่อน)

1. **🔥 แก้ bug `runFetch()` ALL** — ตอนนี้ผู้ใช้กด Sync All คิดว่าครบ แต่จริง ๆ ไม่ได้ข้อมูลผู้สูงอายุ
2. **🔥 แก้ cache invalidation** — ป้องกันข้อมูลเก่าแสดงหลัง sync ใหม่
3. **🔐 ย้าย PIN ไป ScriptProperties + hash** — ตอนนี้เดา 4 หลักได้
4. **📋 เพิ่ม audit log + alert** — PDPA compliance + รู้ทันทีถ้าระบบล้ม
5. **🏗️ สร้าง git repo + clasp** — เปิดทาง refactor และ rollback ในอนาคต

---

## 📚 เอกสารอ้างอิง (Context7)

- Google Apps Script — Triggers (`ScriptApp.newTrigger`, `deleteTrigger`, `ClockTriggerBuilder`)
  - https://developers.google.com/apps-script/guides/triggers/installable
  - https://developers.google.com/apps-script/reference/script
- PropertiesService — best practices
  - https://developers.google.com/apps-script/guides/properties
- V8 runtime migration (Rhino vs V8 for shared resources)
  - https://developers.google.com/apps-script/guides/v8-runtime/migration
