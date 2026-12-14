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
| 2026-07-19 15:08:13 | admin@example.com | ALL | LOGIN_SUCCESS | role=SUPER_ADMIN |
| 2026-07-19 15:25:00 | admin@example.com | ALL | RUN_FETCH | NCDS |
| 2026-07-19 15:30:00 | unit-head@example.com | ป่าแดด | LOGIN_DENIED | inactive |

### Action types
- `LOGIN_SUCCESS` — user login สำเร็จ
- `LOGIN_DENIED` — user login ไม่สำเร็จ (ดู `details` สำหรับเหตุผล)
- `RUN_FETCH` — SUPER_ADMIN รัน sync ข้อมูล
- `VIEW_SYNC_STATUS` — SUPER_ADMIN เปิด Sync Console

---

## 4. รัน sync ข้อมูล (SUPER_ADMIN เท่านั้น)

### ผ่านหน้าเว็บ
1. Login ที่ `https://3doctor-dashboard.pages.dev` ด้วยบัญชี `SUPER_ADMIN`
2. คลิกปุ่ม **"Sync Console"** (ขวาบน — หรือเปิด `https://3doctor-dashboard.pages.dev/sync` มีเฉพาะ `SUPER_ADMIN`)
3. เลือก module ที่จะ sync:
   - **NCDs** — ข้อมูลอสม. ต่อสู้โรค NCDs
   - **CARB** — ข้อมูลชวนนับคาร์บ
   - **ผู้สูงอายุ** — ข้อมูลผู้สูงอายุ (รอ + คัดกรองแล้ว)
   - **ทั้งหมด** — sync ทุก module
4. ดู terminal log จนกว่าจะเสร็จ

### Sync อัตโนมัติ
- ระบบตั้ง trigger ดึงข้อมูลทุก 6 ชม. อัตโนมัติ
- ดู trigger ได้ที่ Apps Script Editor → **Triggers** (รูปนาฬิกา)

---

## 5. ปัญหา user แจ้งมา + วิธีแก้

### "User login ไม่ได้ — user not authorized"
- ตรวจ `USERS` sheet → เพิ่ม email ถ้ายังไม่มี
- ตรวจ email ตรงกับที่ user ใช้ไหม (Gmail ละ dots แต่ระบบ preserve dots ไว้)

### "User login ไม่ได้ — Access blocked: App not verified"
- ตรวจ Google Cloud Console → OAuth consent screen → Test users → เพิ่ม email

### "User login ผ่าน แต่ไม่เห็นข้อมูล"
- ตรวจ `USERS` sheet → `active=true`?
- ตรวจ `USERS.tambon` → มีค่าที่ระบุไว้หรือไม่? (หากว่างและไม่ใช่ `SUPER_ADMIN` ระบบ fail-closed ด้วย `['__NO_TAMBON__']` จะคืน 0 แถว)
- ตรวจว่าชื่อใน `USERS.tambon` สะกดตรงกับคอลัมน์ `ตำบล` ใน `NCDS_DATA` / `CARB_DATA` / `ELDERLY_WAIT` / `ELDERLY_OK` หรือไม่ (รองรับหลายตำบลคั่นด้วย `,` เช่น `บ้านหนุน,เตาปูน`)
- หากเพิ่งเปลี่ยน `USERS.tambon` ให้ user logout แล้ว login ใหม่เพื่อสร้าง session ใหม่ (session cache เดิมมี TTL 1 ชม.)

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
- [GLOSSARY.md](../GLOSSARY.md) — โครงสร้าง 8 Google Sheets และ Domain Vocabulary
- [DESIGN.md](../DESIGN.md) — As-Is Design System Snapshot
- [AGENTS.md](../AGENTS.md) และ [docs/agent-workflow.md](agent-workflow.md) — Governance & Multi-Agent Rules
- [docs/adr/](adr/) — Architecture Decision Records (`0001`–`0005`)
- [docs/archive/README.md](archive/README.md) — ดัชนีเอกสารประวัติศาสตร์ v4.x (รวม `SYSTEM_REVIEW.md` historical snapshot)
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
