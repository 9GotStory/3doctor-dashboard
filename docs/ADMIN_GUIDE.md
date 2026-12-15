# คู่มือ Admin — 3Doctor Dashboard

คู่มือสำหรับ SUPER_ADMIN (เจ้าหน้าที่ สสอ.) สำหรับดูแลระบบ

## บทบาทของผู้ใช้ (Roles)

| Role | สิทธิ์ | PDPA Name Masking | ใคร |
|---|---|---|---|
| `SUPER_ADMIN` | เห็นข้อมูลทุก `ตำบล` ทั่วอำเภอ + เข้า Sync Console (`/sync`) | ไม่ปกปิดชื่อ (เห็นชื่อเต็ม) | เจ้าหน้าที่ สสอ. |
| `UNIT_ADMIN` | เห็นเฉพาะข้อมูล `ตำบล` ที่กำหนดใน `USERS.tambon` | ปกปิดชื่อฝั่งเซิร์ฟเวอร์ (`PDPA`) | หัวหน้า รพ.สต. |
| `STAFF` | เห็นเฉพาะข้อมูล `ตำบล` ที่กำหนดใน `USERS.tambon` (เหมือน `UNIT_ADMIN`) | ปกปิดชื่อฝั่งเซิร์ฟเวอร์ (`PDPA`) | พนักงาน รพ.สต. / อสม. |

---

## 1. เพิ่ม user ใหม่

### ขั้นตอนที่ 1 — เพิ่มใน USERS sheet

เปิด Spreadsheet host → sheet `USERS` → เพิ่ม row (ระบบ `readUsers()` อ่านตามชื่อคอลัมน์ header จึงรองรับลำดับคอลัมน์ที่ยืดหยุ่น; คอลัมน์ `unit_code` เป็น legacy เก็บไว้เพื่อ backward compatibility เท่านั้น):

| email | tambon | role | active | added_at | notes |
|---|---|---|---|---|---|
| unit-head@example.com | ป่าแดด | UNIT_ADMIN | true | 2026-07-19 | หัวหน้า รพ.สต.ป่าแดด |
| staff1@example.com | บ้านหนุน,เตาปูน | STAFF | true | 2026-07-19 | เจ้าหน้าที่ รพ.สต. (รับผิดชอบหลายตำบล) |

⚠ **ข้อควรระวังในการกรอก `USERS` sheet:**
- **ห้ามใส่ email ผิด** — email ต้องเป็น Gmail ที่ user ใช้จริง ๆ
  - กรอกตัวพิมพ์เล็ก/ใหญ่: ระบบ normalize ให้อัตโนมัติ
  - กรอก `+tag@gmail.com` หรือ `@googlemail.com`: ระบบ normalize เป็น `@gmail.com` ให้อัตโนมัติ (preserve dots)
- **ต้องกรอก `tambon` สำหรับ `UNIT_ADMIN` และ `STAFF`** — ใช้ชื่อตำบลที่ตรงกับคอลัมน์ `ตำบล` ใน data sheets (ถ้าดูแลหลายตำบลให้คั่นด้วยจุลภาค `,` เช่น `บ้านหนุน,เตาปูน`)
- หากบัญชีที่ไม่ใช่ `SUPER_ADMIN` ปล่อย `tambon` ว่างไว้ ระบบจะใช้ fail-closed sentinel (`['__NO_TAMBON__']`) ทำให้เห็น **0 แถว** เพื่อป้องกันข้อมูลรั่วไหลข้ามพื้นที่
- สำหรับ `SUPER_ADMIN` สามารถเว้น `tambon` ว่างไว้ได้ (เห็นทุกตำบลทั่วอำเภอ)

### ขั้นตอนที่ 2 — เพิ่ม email ใน Google Cloud Console

**จำเป็น**: เพราะ App ยังอยู่ใน "Testing" mode → ต้อง add email เป็น Test user

1. เปิด [Google Cloud Console](https://console.cloud.google.com/)
2. เลือก project `3doctor-song-auth` (หรือที่คุณสร้างไว้)
3. เมนูซ้าย → **APIs & Services** → **OAuth consent screen**
4. คลิก **"AUDIENCE"** → **"Test users"** → คลิก **"+ ADD USERS"**
5. ใส่ email ของ user → Save

⚠ **ไม่ต้องทำขั้นตอนนี้** ถ้า user อยู่ใน Test users แล้ว

### ขั้นตอนที่ 3 — แจ้ง user

ส่ง URL dashboard ให้ user:
```
https://3doctor-dashboard.pages.dev
```

แนบคู่มือ: [docs/USER_GUIDE.md](USER_GUIDE.md)

---

## 2. จัดการ รพ.สต. (UNITS sheet)

เปิด sheet `UNITS` (ทะเบียนอ้างอิงหน่วยบริการและตำบล — การจำกัดสิทธิ์ข้อมูลปัจจุบันใช้ `USERS.tambon` เทียบกับคอลัมน์ `ตำบล` ใน data sheets โดยตรง ไม่ได้ใช้ `unit_code` injection แล้ว):

| code | name | tambon | active |
|---|---|---|---|
| 10954 | รพ.สต.ป่าแดด | ป่าแดด | true |
| 10955 | รพ.สต.ตูม | ตูม | true |
| ... | ... | ... | ... |

### เพิ่ม รพ.สต. ใหม่
เพิ่ม row ใหม่ใน `UNITS` sheet — `code` ต้องไม่ซ้ำ (หลังแก้ไข สามารถรัน `invalidateUnitsCache()` ใน Apps Script Editor เพื่อล้าง cache `unitsList`)

### ปิดการใช้งาน รพ.สต.
ตั้ง `active` = `false` ใน `UNITS` sheet เพื่อซ่อนหน่วยบริการจากรายการ `readUnits()` — หากต้องการปิดสิทธิ์การเข้าถึงของผู้ใช้ ให้ตั้ง `active = false` ใน `USERS` sheet

---

## 3. ดู audit log (AUDIT_LOG sheet)

Sheet `AUDIT_LOG` เก็บประวัติการใช้งาน (คอลัมน์ที่ 3 คือ `scope` เก็บค่า `tambon` ของ user หรือ `ALL` สำหรับ `SUPER_ADMIN`):

| timestamp | email | scope | action | details |
|---|---|---|---|---|
| 2026-10-05 15:08:13 | admin@example.com | ALL | LOGIN_SUCCESS | role=SUPER_ADMIN |
| 2026-10-05 15:24:10 | admin@example.com | ALL | VIEW_SYNC_STATUS | 2570 |
| 2026-10-05 15:25:00 | admin@example.com | ALL | RUN_FETCH | NCDS [2570] |
| 2026-10-05 15:30:00 | unit-head@example.com | ป่าแดด | LOGIN_DENIED | inactive |

### Action types
- `LOGIN_SUCCESS` — user login สำเร็จ
- `LOGIN_DENIED` — user login ไม่สำเร็จ (ดู `details` สำหรับเหตุผล)
- `RUN_FETCH` — SUPER_ADMIN รัน sync ข้อมูล (`details` ระบุ `<moduleKey> [<budgetYear>]`)
- `VIEW_SYNC_STATUS` — SUPER_ADMIN เปิด Sync Console (`details` ระบุ `<budgetYear>`)

---

## 4. รัน sync ข้อมูลและจัดการหลายปีงบประมาณ (SUPER_ADMIN เท่านั้น)

### ผ่านหน้าเว็บ (Sync Console)
1. Login ที่ `https://3doctor-dashboard.pages.dev` ด้วยบัญชี `SUPER_ADMIN`
2. คลิกปุ่ม **"Sync Console"** (ขวาบน — หรือเปิด `https://3doctor-dashboard.pages.dev/sync` มีเฉพาะ `SUPER_ADMIN`)
3. เลือก **ปีงบประมาณ** จาก dropdown ด้านขวาบน (ค่าเริ่มต้นคือ **ปีงบประมาณปัจจุบัน** เช่น `2570` และเลือก backfill ย้อนหลังได้สูงสุด 2 ปี หรือเลือกปีที่มีข้อมูลเดิมอยู่แล้ว เช่น `2569`)
4. เลือก module ที่จะ sync สำหรับปีงบประมาณที่เลือก:
   - **NCDs** — ข้อมูลอสม. ต่อสู้โรค NCDs (`report_budget=<YEAR>`)
   - **CARB** — ข้อมูลชวนนับคาร์บ (`report_budget=<YEAR>`)
   - **ผู้สูงอายุ** — ข้อมูลผู้สูงอายุ รอคัดกรอง + คัดกรองแล้ว (`bgYear=<YEAR>`)
   - **ทั้งหมด** — sync ทุก module ของปีงบประมาณที่เลือก
5. ดู terminal log จนกว่าจะเสร็จ (ระบบรองรับ CodeIgniter 4 session `3doctor_ci4_session` + `GET /main/csrf/refresh` + `csrf_test_name` rotation อัตโนมัติ และแสดงข้อความวิเคราะห์ความผิดพลาดแบบปกปิด PII หากมีข้อผิดพลาด)

### Sync อัตโนมัติ (Oct-1 Auto-Sync)
- ระบบตั้ง trigger `fetchAll()` ดึงข้อมูลทุก **6 ชม.** อัตโนมัติ โดยคำนวณ **ปีงบประมาณปัจจุบัน** ตามเวลาไทย (`Asia/Bangkok`, UTC+7) และ **เปลี่ยนปีงบประมาณใหม่อัตโนมัติทุกวันที่ 1 ตุลาคม** (เช่น 1 ต.ค. 2569 → ปีงบประมาณ `2570`) โดยไม่ต้องแก้โค้ด
- ทุกครั้งที่รอบปกติ (6 ชม.) เริ่มทำงาน ระบบจะรีเซ็ต `RETRY_COUNT` เดิมโดยอัตโนมัติ (ป้องกันการค้างที่สถานะ `หยุดลองใหม่แล้ว`)
- หากมีบาง module ล้มเหลว ระบบจะตั้ง one-time trigger `retryFetch()` ใหม่ใน 10 นาที (สูงสุด 5 ครั้ง) เฉพาะปีงบประมาณนั้น (`RETRY_BUDGET_YEAR`) และล้าง cache (`CACHE_VER`) เสมอเมื่อจบการทำงาน
- ดู trigger ได้ที่ Apps Script Editor → **Triggers** (รูปนาฬิกา)

### โครงสร้าง Google Sheets แบบแยกปีงบประมาณ (4 ชีทปฏิบัติการ + 4 ชีทข้อมูลต่อปี)
- **4 ชีทปฏิบัติการคงที่:** `META`, `USERS`, `UNITS`, `AUDIT_LOG`
- **4 ชีทข้อมูลแยกตามปีงบประมาณ (เก็บถาวรทุกปีที่เคย sync — ไม่ลบปีเก่าอัตโนมัติ):**
  - **ปีงบประมาณ `2569` (legacy baseline — ไม่ต้องย้ายข้อมูล):** ใช้ชื่อชีทเดิม `NCDS_DATA`, `CARB_DATA`, `ELDERLY_WAIT`, `ELDERLY_OK` และ `META` prefix เดิม (`NCDS_*`, `CARB_*`, `ELDERLY_WAIT_*`, `ELDERLY_OK_*`)
  - **ปีงบประมาณอื่น ๆ (`2570`, `2571`, ...):** สร้างชีทอัตโนมัติในรูปแบบ `<SHEET>_<YEAR>` (เช่น `NCDS_DATA_2570`, `CARB_DATA_2570`, `ELDERLY_WAIT_2570`, `ELDERLY_OK_2570`) และ `META` prefix `<KEY>_<YEAR>_*`
- บนหน้า Dashboard ผู้ใช้สามารถสลับดูข้อมูลย้อนหลังได้จาก dropdown **`เลือกปีงบประมาณ`** (หลังเปลี่ยนปี 1 ต.ค. หากปีใหม่ยังไม่ได้ sync Dashboard จะแสดงปีล่าสุดที่มีข้อมูลไว้ก่อนอัตโนมัติ)

---

## 5. ปัญหา user แจ้งมา + วิธีแก้

### "User login ไม่ได้ — user not authorized"
- ตรวจ `USERS` sheet → เพิ่ม email ถ้ายังไม่มี
- ตรวจ email ตรงกับที่ user ใช้ไหม (Gmail ละ dots แต่ระบบ preserve dots ไว้)

### "User login ไม่ได้ — Access blocked: App not verified"
- ตรวจ Google Cloud Console → OAuth consent screen → Test users → เพิ่ม email

### "User login ผ่าน แต่ไม่เห็นข้อมูล"
- ตรวจ **ปีงบประมาณ** ที่เลือกบน Dashboard — หากผู้ใช้สลับไปยังปีที่ยังไม่เคย sync ข้อมูลจะว่าง (ให้ `SUPER_ADMIN` กด sync ปีนั้นใน Sync Console หรือสลับกลับไปยังปีที่มีข้อมูล)
- ตรวจ `USERS` sheet → `active=true`?
- ตรวจ `USERS.tambon` → มีค่าที่ระบุไว้หรือไม่? (หากว่างและไม่ใช่ `SUPER_ADMIN` ระบบ fail-closed ด้วย `['__NO_TAMBON__']` จะคืน 0 แถว)
- ตรวจว่าชื่อใน `USERS.tambon` สะกดตรงกับคอลัมน์ `ตำบล` ใน data sheets (`NCDS_DATA*` / `CARB_DATA*` / `ELDERLY_WAIT*` / `ELDERLY_OK*`) หรือไม่ (รองรับหลายตำบลคั่นด้วย `,` เช่น `บ้านหนุน,เตาปูน`)
- หากเพิ่งเปลี่ยน `USERS.tambon` ให้ user logout แล้ว login ใหม่เพื่อสร้าง session ใหม่ (session cache เดิมมี TTL 1 ชม.)

### "Sync Console ล้มเหลว (Login / CSRF / Export HTTP 403 หรือ ไม่พบ session cookie)"
- ตรวจ Terminal log ใน Sync Console (แสดง HTTP status และข้อความที่ผ่าน `maskPII()` แล้ว)
- ตรวจ credentials ใน Apps Script (`LOGIN_PID` / `LOGIN_PASSWORD`) โดยรัน `setCredentials()` ใหม่หากรหัสผ่านเปลี่ยน
- ตรวจว่าเว็บไซต์ `https://3doctor.hss.moph.go.th` เปิดใช้งานปกติหรือไม่ (หากระบบต้นทางเปลี่ยนชื่อ cookie/CSRF หรือปิดปรับปรุง ดูรายละเอียดที่ Apps Script Editor → **Executions**)

### "User login ไม่ได้ — script.google.com ปฏิเสธการเชื่อมต่อ"
- มักเกิดจากการเปิดลิงก์ Apps Script `/exec` เก่าโดยตรงใน browser ที่มีหลาย Gmail accounts
- แนะนำ user เข้าผ่าน **`https://3doctor-dashboard.pages.dev`** แทน หรือใช้ Incognito window

---

## 6. ข้อจำกัดของระบบ

| ข้อจำกัด | ค่า | หมายเหตุ |
|---|---|---|
| Users สูงสุด | 100 | Google OAuth Testing mode limit — เกินนี้ต้อง verify app |
| Session TTL | 1 ชม. | หลังจาช่วงไร้การใช้งาน — user ต้อง login ใหม่ |
| Cache TTL | 5-10 นาที | ข้อมูล dashboard อัปเดตทุก 5-10 นาที |
| Sync rate | ทุก 6 ชม. | Trigger อัตโนมัติ + กด manual ได้ |

---

## 7. งาน admin ประจำ

### รายสัปดาห์
- ตรวจ AUDIT_LOG — ดู LOGIN_DENIED ผิดปกติ
- ตรวจ sync status — ดู Meta sheet หรือ Sync Console
- ตรวจว่ามี user ใหม่ขอเพิ่มไหม

### รายเดือน
- สำรองข้อมูล Spreadsheet (File → Make a copy)
- ตรวจ Test users list — ล้าง user ที่ไม่ใช้แล้ว
- อัปเดต UNITS sheet ถ้ามี รพ.สต. เปลี่ยน

---

## 8. Setup ครั้งแรก (สำหรับ deployer)

ถ้าต้อง setup ใหม่บน Apps Script project ใหม่ ดูเอกสาร SSOT ต่อไปนี้:
- [README.md](../README.md) — ภาพรวมโครงสร้าง ขั้นตอน offline verification และ fail-closed deploy
- [PRODUCT.md](../PRODUCT.md) — As-Is Product Truth & Core Modules
- [GLOSSARY.md](../GLOSSARY.md) — โครงสร้าง Google Sheets แบบแยกปีงบประมาณ (4 ชีทปฏิบัติการ + 4 ชีทข้อมูลต่อปี) และ Domain Vocabulary
- [DESIGN.md](../DESIGN.md) — As-Is Design System Snapshot
- [AGENTS.md](../AGENTS.md) และ [docs/agent-workflow.md](agent-workflow.md) — Governance & Multi-Agent Rules
- [docs/adr/](adr/) — Architecture Decision Records (`0001`–`0006`)
- [docs/archive/README.md](archive/README.md) — ดัชนีเอกสารประวัติศาสตร์ v4.x (รวม `SYSTEM_REVIEW.md` historical snapshot)
- **ลำดับการ Deploy (GAS-First Deployment Order):** เมื่อมีการอัปเดต API หรือโครงสร้างหลายปีงบประมาณ ให้ deploy **GAS Backend** (`./deploy.sh` หรือ `./deploy.ps1`) **ก่อน** deploy **Cloudflare Pages Frontend** เสมอ เพื่อให้ endpoint `getBudgetYears` และพารามิเตอร์ `budgetYear` พร้อมใช้งานบนเซิร์ฟเวอร์ก่อนที่หน้าเว็บจะเรียกใช้
- Script properties ที่ต้องตั้ง (Apps Script Editor → Project Settings → Script properties):
  - `OAUTH_CLIENT_ID` — Google Cloud Console OAuth Client ID
  - `OAUTH_CLIENT_SECRET` — Google Cloud Console Client Secret
  - `FRONTEND_URL` — Cloudflare Pages Production URL (default `https://3doctor-dashboard.pages.dev`; ต้องใส่ `https://3doctor-dashboard.pages.dev/auth/callback` ใน Authorized redirect URIs ของ Google Cloud Console)
  - `OAUTH_REDIRECT_URI` — URL `/exec` ของ Apps Script (legacy/fallback)
  - `LOGIN_PID` + `LOGIN_PASSWORD` — credentials สำหรับ 3doctor API (ตั้งผ่าน `setCredentials()`)

---

## ติดต่อเมื่อมีปัญหาเทคนิค

- ดู Stackdriver logs: Apps Script Editor → **Executions** (รูปเครื่องหมาย >)
- หรือดู **Stackdriver Error Reporting** ใน Google Cloud Console
