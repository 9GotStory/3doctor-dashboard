# คู่มือ Admin — 3Doctor Dashboard

คู่มือสำหรับ SUPER_ADMIN (เจ้าหน้าที่ สสอ.) สำหรับดูแลระบบ

## บทบาทของผู้ใช้ (Roles)

| Role | สิทธิ์ | ใคร |
|---|---|---|
| `SUPER_ADMIN` | เห็นข้อมูลทุก รพ.สต. + เข้า Sync Console + จัดการ users | เจ้าหน้าที่ สสอ. |
| `UNIT_ADMIN` | เห็นข้อมูล รพ.สต. ตัวเอง | หัวหน้า รพ.สต. |
| `STAFF` | เห็นข้อมูล รพ.สต. ตัวเอง (เหมือน UNIT_ADMIN) | พนักงาน รพ.สต. / อสม. |

---

## 1. เพิ่ม user ใหม่

### ขั้นตอนที่ 1 — เพิ่มใน USERS sheet

เปิด Spreadsheet host → sheet `USERS` → เพิ่ม row:

| email | unit_code | role | active | added_at | notes |
|---|---|---|---|---|---|
| somchai@gmail.com | 10954 | UNIT_ADMIN | true | 2026-07-19 | หัวหน้า รพ.สต.ป่าแดด |
| nurse1@gmail.com | 10955 | STAFF | true | 2026-07-19 | พยาบาล รพ.สต.ตูม |

⚠ **ห้ามใส่ email ผิด** — email ต้องเป็น Gmail ที่ user ใช้จริง ๆ
- กรอกตัวพิมพ์เล็ก/ใหญ่: ระบบ normalize ให้อัตโนมัติ
- กรอก `+tag@gmail.com`: ระบบ strip tag ให้อัตโนมัติ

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
https://script.google.com/macros/s/AKfycbyco64kA67KbZFp6FNeLLXSxKZtLK59xA1RGlxZ2udMfy62UfIR-1KRawE-xBQMbu0/exec
```

แนบคู่มือ: `docs/USER_GUIDE.md`

---

## 2. จัดการ รพ.สต. (UNITS sheet)

เปิด sheet `UNITS`:

| code | name | tambon | active |
|---|---|---|---|
| 10954 | รพ.สต.ป่าแดด | ป่าแดด | true |
| 10955 | รพ.สต.ตูม | ตูม | true |
| ... | ... | ... | ... |

### เพิ่ม รพ.สต. ใหม่
เพิ่ม row ใหม่ใน UNITS sheet — `code` ต้องไม่ซ้ำ

### ปิดการใช้งาน รพ.สต.
ตั้ง `active` = `false` — user ที่มี unit_code นี้จะเห็นข้อมูลเก่า แต่ไม่เห็นของใหม่

---

## 3. ดู audit log (AUDIT_LOG sheet)

Sheet `AUDIT_LOG` เก็บประวัติการใช้งาน:

| timestamp | email | unit_code | action | details |
|---|---|---|---|---|
| 2026-07-19 15:08:13 | mister.gotx@gmail.com | (ว่าง) | LOGIN_SUCCESS | role=SUPER_ADMIN |
| 2026-07-19 15:25:00 | mister.gotx@gmail.com | (ว่าง) | RUN_FETCH | NCDS |
| 2026-07-19 15:30:00 | somchai@gmail.com | 10954 | LOGIN_DENIED | inactive |

### Action types
- `LOGIN_SUCCESS` — user login สำเร็จ
- `LOGIN_DENIED` — user login ไม่สำเร็จ (ดู `details` สำหรับเหตุผล)
- `RUN_FETCH` — SUPER_ADMIN รัน sync ข้อมูล
- `VIEW_SYNC_STATUS` — SUPER_ADMIN เปิด Sync Console

---

## 4. รัน sync ข้อมูล (SUPER_ADMIN เท่านั้น)

### ผ่านหน้าเว็บ
1. Login ที่ `/exec`
2. คลิกปุ่ม **"Sync Console"** (ขวาบน — มีเฉพาะ SUPER_ADMIN)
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
- ตรวจ USERS sheet → เพิ่ม email ถ้ายังไม่มี
- ตรวจ email ตรงกับที่ user ใช้ไหม (Gmail ละ dots แต่ระบบ preserve dots ไว้)

### "User login ไม่ได้ — Access blocked: App not verified"
- ตรวจ Google Cloud Console → OAuth consent screen → Test users → เพิ่ม email

### "User login ผ่าน แต่ไม่เห็นข้อมูล"
- ตรวจ USERS sheet → `active=true`?
- ตรวจ UNITS sheet → `unit_code` ของ user มีอยู่จริง?
- ตรวจข้อมูลใน `NCDS_DATA`/`CARB_DATA`/`ELDERLY_WAIT`/`ELDERLY_OK` มี `unit_code` ตรงกับ user?
  - ถ้าเป็น `LEGACY` → ยังไม่ได้ทำ Phase 5 (per-unit fetch) — admin sync ครั้งต่อไปจะ tag เป็น unit_code จริง

### "User login ไม่ได้ — script.google.com ปฏิเสธการเชื่อมต่อ"
- เป็น multi-account issue (Google bug)
- แนะนำ user ใช้ incognito หรือ URL `/u/0/exec`, `/u/1/exec` ฯลฯ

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

ถ้าต้อง setup ใหม่บน Apps Script project ใหม่ ดู:
- `docs/archive/SYSTEM_REVIEW.md` — ภาพรวมระบบ (historical v4.0.0 snapshot; ดู `docs/archive/README.md`)
- `README.md` — ขั้นตอน deploy
- Script properties ที่ต้องตั้ง:
  - `OAUTH_CLIENT_ID` — Google Cloud Console OAuth Client ID
  - `OAUTH_CLIENT_SECRET` — Google Cloud Console Client Secret
  - `OAUTH_REDIRECT_URI` — URL `/u/0/exec` ของ Apps Script
  - `LOGIN_PID` + `LOGIN_PASSWORD` — credentials สำหรับ 3doctor API

---

## ติดต่อเมื่อมีปัญหาเทคนิค

- ดู Stackdriver logs: Apps Script Editor → **Executions** (รูปเครื่องหมาย >)
- หรือดู **Stackdriver Error Reporting** ใน Google Cloud Console
