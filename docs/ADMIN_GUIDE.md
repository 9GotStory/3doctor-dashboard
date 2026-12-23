# คู่มือ Admin — 3Doctor Dashboard (v6.0.0)

คู่มือสำหรับ `SUPER_ADMIN` (เจ้าหน้าที่ สสอ.สอง) สำหรับดูแลระบบ 3Doctor Dashboard บน **Cloudflare Workers + Static Assets + Cloudflare D1** ([ADR-0007](adr/0007-cloudflare-workers-d1-single-worker-migration.md))

> **หมายเหตุ Parallel-Run:** ในช่วง 7 วันหลัง Production Cutover ระบบ GAS เดิม (`@160`, `gas-deployed/v5.7.0`) และ `https://3doctor-dashboard.pages.dev` ยังคงเปิดใช้งานแบบ read-only เพื่อสำรอง rollback ดูรายละเอียดการ deploy ที่ [docs/deployment.md](deployment.md)

## บทบาทของผู้ใช้ (Roles)

| Role | สิทธิ์ | PDPA Name Masking | ใคร |
|---|---|---|---|
| `SUPER_ADMIN` | เห็นข้อมูลทุก `ตำบล` ทั่วอำเภอ + เข้า Sync Console (`/sync`) | ไม่ปกปิดชื่อ (เห็นชื่อเต็ม) | เจ้าหน้าที่ สสอ. |
| `UNIT_ADMIN` | เห็นเฉพาะข้อมูล `ตำบล` ที่กำหนดใน `users.tambon` | ปกปิดชื่อฝั่งเซิร์ฟเวอร์ (`PDPA`) | หัวหน้า รพ.สต. |
| `STAFF` | เห็นเฉพาะข้อมูล `ตำบล` ที่กำหนดใน `users.tambon` (เหมือน `UNIT_ADMIN`) | ปกปิดชื่อฝั่งเซิร์ฟเวอร์ (`PDPA`) | พนักงาน รพ.สต. / อสม. |

---

## 1. เพิ่มหรือจัดการผู้ใช้ (ตาราง `users` ใน Cloudflare D1)

> **Phase 1 Ops:** ปัจจุบันจัดการตาราง `users` และ `units` ผ่าน Wrangler CLI (ดูรายละเอียดเต็มใน [docs/deployment.md](deployment.md#8-phase-1-admin-cli-operations-users--units)) ส่วนหน้า `/admin` UI สำหรับ `SUPER_ADMIN` อยู่ใน Phase 2 แยกต่างหาก

### ขั้นตอนที่ 1 — เพิ่ม/แก้ไขในตาราง `users` ของ D1

```bash
pnpm exec wrangler d1 execute DB --remote --env production \
  --command "INSERT INTO users (email, tambon, role, active, notes) VALUES ('unit-head@example.com', 'บ้านกลาง', 'UNIT_ADMIN', 1, 'หัวหน้า รพ.สต.บ้านกลาง') ON CONFLICT(email) DO UPDATE SET tambon=excluded.tambon, role=excluded.role, active=excluded.active, notes=excluded.notes;"
```

⚠ **ข้อควรระวังในการกรอกข้อมูล `users`:**
- **ห้ามใส่ email ผิด** — email ต้องเป็น Gmail ที่ user ใช้จริง ๆ (ระบบ normalize ตัวพิมพ์เล็ก/ใหญ่, `+tag@gmail.com` และ `@googlemail.com` เป็น `@gmail.com` อัตโนมัติ โดยคงจุด `.` ไว้)
- **ต้องกรอก `tambon` สำหรับ `UNIT_ADMIN` และ `STAFF`** — ใช้ชื่อตำบลที่ตรงกับคอลัมน์ `ตำบล` ในข้อมูลจริง (หลายตำบลคั่นด้วยจุลภาค `,` เช่น `บ้านกลาง,บ้านหนุน`)
- หากบัญชีที่ไม่ใช่ `SUPER_ADMIN` ปล่อย `tambon` ว่างไว้ ระบบจะ fail-closed ด้วย sentinel `['__NO_TAMBON__']` ทำให้เห็น **0 แถว** เพื่อป้องกันข้อมูลรั่วไหลข้ามพื้นที่
- สำหรับ `SUPER_ADMIN` สามารถเว้น `tambon` ว่างไว้ได้ (เห็นทุกตำบลทั่วอำเภอ)

### ปิดสิทธิ์ผู้ใช้อย่างเร่งด่วน (Instant Revocation)

```bash
pnpm exec wrangler d1 execute DB --remote --env production \
  --command "UPDATE users SET active = 0 WHERE email = 'staff@example.com';"
```

เพราะทุก API request ตรวจสอบ `sessions INNER JOIN users ON users.email = sessions.user_email AND users.active = 1` การตั้ง `active = 0` จะมีผล **ทันทีใน request ถัดไป** โดยไม่ต้องรอ session หมดอายุ 1 ชั่วโมง

### ขั้นตอนที่ 2 — เพิ่ม email ใน Google Cloud Console

**จำเป็น** หาก App ยังอยู่ใน "Testing" mode → ต้อง add email เป็น Test user:

1. เปิด [Google Cloud Console](https://console.cloud.google.com/) → เลือก project
2. เมนูซ้าย → **APIs & Services** → **OAuth consent screen** → **Audience** → **Test users** → **+ ADD USERS**
3. ใส่ email ของ user → Save

### ขั้นตอนที่ 3 — แจ้ง user

ส่ง Production Worker URL ให้ผู้ใช้พร้อมแนบคู่มือ [docs/USER_GUIDE.md](USER_GUIDE.md)

---

## 2. จัดการหน่วยบริการ (ตาราง `units` ใน Cloudflare D1)

ตาราง `units` (`code`, `name`, `tambon`, `active`) เป็นทะเบียนอ้างอิงหน่วยบริการและตำบล (การจำกัดสิทธิ์ข้อมูลใช้ `users.tambon` เทียบกับคอลัมน์ `tambon` ใน SQL โดยตรง):

```bash
# ดูรายการหน่วยบริการทั้งหมด
pnpm exec wrangler d1 execute DB --remote --env production \
  --command "SELECT code, name, tambon, active FROM units ORDER BY code;"

# เพิ่มหรืออัปเดตหน่วยบริการ
pnpm exec wrangler d1 execute DB --remote --env production \
  --command "INSERT INTO units (code, name, tambon, active) VALUES ('00588', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง', 'บ้านกลาง', 1) ON CONFLICT(code) DO UPDATE SET name=excluded.name, tambon=excluded.tambon, active=excluded.active;"
```

---

## 3. ดูประวัติการใช้งาน (ตาราง `audit_log` ใน D1)

ตาราง `audit_log` เก็บประวัติการทำงาน (`timestamp_ict`, `email`, `scope`, `action`, `details`):

```bash
pnpm exec wrangler d1 execute DB --remote --env production \
  --command "SELECT timestamp_ict, email, scope, action, details FROM audit_log ORDER BY id DESC LIMIT 30;"
```

### Action types
- `LOGIN_SUCCESS` — user login สำเร็จ (`details` ระบุ `role=<ROLE>`)
- `LOGIN_DENIED` — user login ไม่สำเร็จ (`email not in users table` หรือ `inactive`)
- `VIEW_SYNC_STATUS` — `SUPER_ADMIN` เปิด Sync Console (`details` ระบุ `<budgetYear>`)
- `RUN_FETCH` — sync ข้อมูลลง D1 สำเร็จ (`details` ระบุ `<moduleKey> [<budgetYear>] rows=<N> source=<console|runner|import> colo=<COLO>`)

---

## 4. รัน Sync ข้อมูลและจัดการหลายปีงบประมาณ (`SUPER_ADMIN` เท่านั้น)

### 4.1 ผ่านหน้าเว็บ Sync Console (`/sync` — Hybrid `colo: "BKK"`)

1. Login ด้วยบัญชี `SUPER_ADMIN` บนเครื่องที่อยู่ในประเทศไทย (Cloudflare Anycast จะ route request ผ่าน `colo: "BKK"` อัตโนมัติเพื่อผ่าน Geo-IP firewall ของ `3doctor.hss.moph.go.th`)
2. คลิกปุ่ม **"Sync Console"** (หรือเข้า `/sync`)
3. เลือก **ปีงบประมาณ** จาก dropdown ด้านขวาบน (ค่าเริ่มต้นคือ **ปีงบประมาณปัจจุบัน** เช่น `2570` และเลือก backfill ย้อนหลังได้ 2 ปี หรือเลือกปีที่มีข้อมูลเดิมเช่น `2569`)
4. เลือกชุดข้อมูลที่ต้องการดึง:
   - **NCDs** (`report_budget=<YEAR>`)
   - **CARB** (`report_budget=<YEAR>`)
   - **ผู้สูงอายุ** (`ELDERLY_WAIT` + `ELDERLY_OK`, `bgYear=<YEAR>`)
   - **ทั้งหมด** (ครบทั้ง 4 ชุดข้อมูล)
5. ขั้นตอนเบื้องหลัง (ADR-0007):
   - Browser เรียก `POST /api/sync/fetch-raw` → Worker Proxy-Fetch ล็อกอิน CodeIgniter 4 + หมุน `csrf_test_name` และส่งไฟล์ `.xlsx` ดิบกลับมาพร้อม header `X-CF-Colo`
   - Browser แปลง `.xlsx` ด้วย SheetJS (lazy-loaded), **ตัดคอลัมน์ `เลขบัตรประชาชน` ทิ้งก่อนส่งเสมอ** (PDPA Data Minimization) และคำนวณ SHA-256 `content_hash`
   - ตรวจ `POST /api/sync/touch` → หากข้อมูลไม่เปลี่ยนจะข้ามการเขียน D1 ทันที (ประหยัด D1 write quota เหลือเพียง 1 row write)
   - หากมีข้อมูลใหม่จะส่งแบบ `stage` → `chunk` (ทีละ 250 แถว) → `commit` แบบ atomic swap (`sync_meta.active_run_id`) และเรียก `abort` อัตโนมัติหากล้มเหลวกลางทาง (ข้อมูลเดิมไม่เสียหาย)

### 4.2 Sync อัตโนมัติทุกวัน (`scripts/th-sync-runner.mjs` + Oct-1 Rollover)

- รัน `node scripts/th-sync-runner.mjs --module ALL` ผ่าน OS cron วันละ 1 ครั้ง (แนะนำ `08:00 น.` หลังโควตา D1 Free รีเซ็ตตอน `07:00 น.`) บนเครื่องในประเทศไทย (ใช้ `SYNC_RUNNER_TOKEN` เท่านั้น — ไม่เก็บ `LOGIN_PID`/`LOGIN_PASSWORD` บนเครื่อง cron)
- ระบบคำนวณ **ปีงบประมาณปัจจุบัน** ตามเวลาไทย (`Asia/Bangkok`, UTC+7) และ **เปลี่ยนปีงบประมาณใหม่อัตโนมัติทุกวันที่ 1 ตุลาคม** โดยไม่ต้องแก้โค้ด
- ดูวิธีตั้งค่า cron ใน [docs/deployment.md](deployment.md#7-automated-daily-auto-sync-on-thailand-host-scriptsth-sync-runnermjs)

### 4.3 โครงสร้างตาราง Cloudflare D1 (`migrations/0001_init.sql`)

- **ตารางปฏิบัติการ (7 ตาราง):** `users`, `units`, `audit_log`, `oauth_states`, `sessions` (เก็บเฉพาะ SHA-256 `token_hash`), `sync_runs`, `sync_meta`
- **ตารางข้อมูลแยกตาม `budget_year` และ `sync_run_id` (4 ตาราง, เก็บถาวรทุกปีตั้งแต่ `2565..2650` รวมถึง baseline `2569`):** `ncds_records`, `carb_records`, `elderly_wait_records` (มี SQL `CHECK` ห้ามมี `เลขบัตรประชาชน`), `elderly_ok_records` (normalized columns เพื่อ aggregate & paginate ใน SQL)
  - ทั้ง 4 ตารางเป็น `WITHOUT ROWID` และใช้ primary key `(sync_run_id, tambon, row_index)` โดยไม่มี index รอง (`migrations/0004_cluster_dataset_tables.sql`) เพื่อให้เขียน D1 เพียง 1 row ต่อ 1 รายการ **อย่าเพิ่ม index รอง** โดยไม่คำนวณ write quota ก่อน เพราะแต่ละ index บวกอีก 1 row ต่อรายการในทุกรอบ sync

---

## 5. ปัญหาที่พบบ่อย + วิธีแก้

### "User login ไม่ได้ — user not authorized"
- ตรวจตาราง `users` ใน D1 → เพิ่ม email หากยังไม่มี

### "User login ไม่ได้ — user inactive"
- ตรวจคอลัมน์ `active` ในตาราง `users` → แก้เป็น `active = 1`

### "User login ไม่ได้ — Access blocked: App not verified"
- ตรวจ Google Cloud Console → OAuth consent screen → Test users → เพิ่ม email

### "User login ผ่าน แต่ไม่เห็นข้อมูล"
- ตรวจ **ปีงบประมาณ** ที่เลือกบน Dashboard — หากสลับไปยังปีที่ยังไม่เคย sync ข้อมูลจะว่าง
- ตรวจ `users.tambon` — หากว่างและไม่ใช่ `SUPER_ADMIN` ระบบ fail-closed ด้วย `['__NO_TAMBON__']` (0 แถว)
- ตรวจว่าชื่อใน `users.tambon` สะกดตรงกับคอลัมน์ `ตำบล` ในข้อมูลจริงหรือไม่

### "Sync Console ล้มเหลว (`colo` ไม่ใช่ `BKK` หรือ timeout จาก 3doctor)"
- ตรวจบรรทัด `colo=...` ใน Terminal log ของ `/sync`: หากไม่ใช่ `BKK` (เช่นเปิด VPN ไปต่างประเทศ) ให้ปิด VPN แล้วลองใหม่จากเครือข่ายในประเทศไทย
- ตรวจ Worker Secrets (`LOGIN_PID`, `LOGIN_PASSWORD`) ด้วย `wrangler secret put` หากมีการเปลี่ยนรหัสผ่านระบบ 3doctor
- ตรวจตาราง `sync_runs` เพื่อดูสถานะรอบล่าสุด:
  ```bash
  pnpm exec wrangler d1 execute DB --remote --env production \
    --command "SELECT run_id, budget_year, module_key, status, received_rows, expected_rows, colo, error_message, started_at FROM sync_runs ORDER BY started_at DESC LIMIT 20;"
  ```

### "403 CSRF_REJECTED"
- ตรวจว่าผู้ใช้เปิดผ่าน origin ของ Worker โดยตรง (ไม่ใช่ iframe ข้ามโดเมน) และ reload หน้าเว็บให้ได้ bundle ล่าสุด

---

## 6. ข้อจำกัดของระบบ (Cloudflare Free Tier)

| ข้อจำกัด | ค่า | หมายเหตุ |
|---|---|---|
| Users สูงสุด (OAuth Testing mode) | 100 | เกินนี้ต้อง publish / verify Google OAuth app |
| Session TTL | 1 ชม. (rolling) | Cookie แบบ `HttpOnly; Secure; SameSite=Lax`; ปิดบัญชีมีผลทันที |
| Worker CPU / request | 10 ms (Free Tier) | แปลง `.xlsx` นอก Worker เสมอ (Browser / `th-sync-runner.mjs`) |
| D1 writes / วัน | 100,000 rows (Free Tier) | มี `content_hash` skip (`/api/sync/touch`) ลดการเขียนซ้ำเหลือ 1 row |
| Sync rate | ทุกวัน (08:00 น.) | `scripts/th-sync-runner.mjs` (Thailand cron) + Manual `/sync` |

---

## 7. งาน Admin ประจำ

### รายสัปดาห์
- ตรวจ `audit_log` (ดู `LOGIN_DENIED` ผิดปกติ) และ `sync_runs` (ดู `status = 'aborted'` หรือ `colo != 'BKK'`)
- ตรวจคำขอเพิ่มผู้ใช้ใหม่ใน `users` และ Google Cloud Console Test users

### รายเดือน
- สำรองข้อมูล D1 ด้วย `pnpm exec wrangler d1 export DB --remote --env production --output /tmp/backup-$(date +%F).sql` (เก็บนอก Git เท่านั้น)
- ล้างผู้ใช้ที่ไม่ใช้งานแล้ว (`active = 0` และลบออกจาก Test users)

---

## เอกสารที่เกี่ยวข้อง

- [docs/deployment.md](deployment.md) — คู่มือ Provision D1, Secrets, Import `2569`, Deploy และ Cron
- [scripts/rollout-wizard.sh](../scripts/rollout-wizard.sh) — Interactive Rollout Wizard
- [docs/USER_GUIDE.md](USER_GUIDE.md) — คู่มือสำหรับผู้ใช้งานทั่วไป
- [docs/MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) — แผนการทดสอบอัตโนมัติและ Manual QA
- [PRODUCT.md](../PRODUCT.md) | [DESIGN.md](../DESIGN.md) | [GLOSSARY.md](../GLOSSARY.md) | [ADR-0007](adr/0007-cloudflare-workers-d1-single-worker-migration.md)
