# คู่มือ Admin — 3Doctor Dashboard (v6.x)

คู่มือสำหรับ `SUPER_ADMIN` (ผู้ดูแลระบบ สสอ.สอง) สำหรับดูแลระบบ 3Doctor Dashboard บน **Cloudflare Workers + Static Assets + Cloudflare D1 Paid Plan (18 ตาราง)** ([ADR-0007](adr/0007-cloudflare-workers-d1-single-worker-migration.md) – [ADR-0013](adr/0013-personal-analytics-and-elderly-unit-resolution.md))

> **Rollback Baseline:** ระบบ GAS เดิม (`@160`, git tag `gas-deployed/v5.7.0`) และ `https://3doctor-dashboard.pages.dev` ดูรายละเอียดการ deploy และ rollback ที่ [docs/deployment.md](deployment.md)

## บทบาทของผู้ใช้ (Four-Tier RBAC — [ADR-0008](adr/0008-personal-registry-and-four-tier-rbac.md))

| Role | ชื่อบนหน้าเว็บ | Dashboard (`/`) | การแสดงชื่อ | `/personal` | `/admin` & `/sync` | ใคร |
| --- | --- | --- | --- | --- | --- | --- |
| `SUPER_ADMIN` | ผู้ดูแลระบบ | ทั้งอำเภอ (17 หน่วยบริการ / 8 ตำบล) | ชื่อเต็ม | อ่านได้ | เข้าได้ | ผู้ดูแลระบบ สสอ.สอง |
| `ADMIN` | เจ้าหน้าที่ สสอ.สอง | ทั้งอำเภอ (17 หน่วยบริการ / 8 ตำบล) | ชื่อเต็ม | อ่านได้ | ไม่ได้ (`403`) | เจ้าหน้าที่ สสอ.สอง |
| `UNIT_ADMIN` | หัวหน้าหน่วยบริการ | เฉพาะหน่วยบริการที่กำหนด (`unit_code`) | ชื่อเต็ม เฉพาะหน่วยบริการของตนเอง | ไม่ได้ (`403`) | ไม่ได้ (`403`) | หัวหน้า รพ.สต. |
| `STAFF` | เจ้าหน้าที่หน่วยบริการ | เฉพาะหน่วยบริการที่กำหนด (`unit_code`) | ชื่อเต็ม เฉพาะหน่วยบริการของตนเอง | ไม่ได้ (`403`) | ไม่ได้ (`403`) | เจ้าหน้าที่ รพ.สต. |

อสม. ไม่มีบัญชีในระบบนี้ เจ้าหน้าที่หน่วยบริการเป็นผู้ดาวน์โหลดรายชื่อและส่งต่อให้ อสม. เอง ([ADR-0019](adr/0019-unit-users-read-names-of-their-own-unit.md))

สสอ.สอง เป็นผู้จัดทำ ควบคุม และติดตามงาน จึงไม่ปรากฏในรายการหน่วยบริการของทุกหน้า รวมถึงหน้า `/admin`

---

## 1. การจัดการระบบผ่านหน้า Admin Portal (`/admin` — `SUPER_ADMIN` เท่านั้น)

ตั้งแต่ Phase 2 ([ADR-0009](adr/0009-admin-portal-area-master-data-and-service-unit-scoping.md)) ผู้ดูแลระบบจัดการบัญชีผู้ใช้ และดูประวัติการใช้งานได้ที่หน้า **`/admin`** (ปุ่ม `จัดการระบบ` บน Header)

**ข้อมูลหน่วยบริการและหมู่บ้านมาจาก `thaiphc` หากพบว่าไม่ถูกต้อง ให้แก้ไขที่ `thaiphc`** ไม่ใช่ที่หน้านี้ ([ADR-0023](adr/0023-source-data-is-read-only-and-unit-scope-of-screening-results.md)) แล้วให้ผู้ดูแลเซิร์ฟเวอร์นำเข้าข้อมูลพื้นที่ใหม่ตาม [docs/deployment.md §7.2](deployment.md#72-นำเข้าหน่วยบริการและหมู่บ้านจาก-thaiphc)

### แท็บ 1: ผู้ใช้งาน (`users`)
รายการนี้บอกอีเมล หมายเหตุ บทบาท ข้อมูลที่บัญชีเห็น และสถานะของทุกบัญชี ค้นหาได้จากอีเมล หน่วยบริการ หรือหมายเหตุ และเลือกดูตามบทบาทหรือสถานะได้ หากบัญชีของหน่วยบริการไม่มีหน่วยบริการที่ใช้ได้ รายการจะบอกว่า **ไม่เห็นข้อมูล**

กด **เพิ่มบัญชี** หรือ **แก้ไข** เพื่อเปิดแบบฟอร์ม ซึ่งมี 5 ส่วน:

| ส่วน | วิธีกรอก |
| --- | --- |
| **อีเมลของบัญชี Google** | อีเมลที่ผู้ใช้จะใช้เข้าสู่ระบบ ระบบปรับเป็นตัวพิมพ์เล็ก ตัด `+tag` และเปลี่ยน `@googlemail.com` เป็น `@gmail.com` ให้เอง เมื่อเพิ่มแล้วจะเปลี่ยนอีเมลไม่ได้ |
| **บทบาท** | เลือก 1 ใน 4 บทบาทตามตารางด้านบน หัวหน้าหน่วยบริการและเจ้าหน้าที่หน่วยบริการมีสิทธิ์เท่ากัน |
| **หน่วยบริการที่บัญชีนี้เห็นข้อมูล** | มีเฉพาะ 2 บทบาทของหน่วยบริการ เลือกอย่างน้อย 1 แห่ง ฟอร์มจะบอกจำนวนหมู่บ้านและตำบลที่หน่วยบริการเหล่านั้นดูแล เลือก สสอ.สอง ไม่ได้ เพราะ สสอ.สอง ไม่ใช่หน่วยบริการ |
| **หมายเหตุ** | ไม่บังคับ ใช้บันทึกชื่อหรือตำแหน่งของผู้ใช้บัญชี |
| **เปิดใช้งานบัญชี** | เมื่อปิดใช้งาน ระบบจะลบ session ของบัญชีนั้นทันที ผู้ใช้จึงออกจากระบบในคำขอถัดไปและเข้าสู่ระบบอีกไม่ได้ |

- **บัญชีของตนเอง:** เปลี่ยนบทบาทหรือปิดใช้งานเองไม่ได้ และแบบฟอร์มจะบอกเหตุผล ระบบจึงมีผู้ดูแลระบบอย่างน้อย 1 บัญชีเสมอ หากต้องการเปลี่ยน ให้ผู้ดูแลระบบคนอื่นแก้ไขให้
- **หน่วยบริการที่ใช้ไม่ได้แล้ว:** หากหน่วยบริการของบัญชีถูกปิดใน `thaiphc` ให้นำออกแล้วเลือกแห่งอื่น หรือปิดใช้งานบัญชีได้ทันทีหากไม่ได้เปลี่ยนหน่วยบริการ
- **บัญชีที่ไม่มีหน่วยบริการที่ใช้ได้** จะเห็นข้อมูล 0 แถว เพื่อไม่ให้เห็นข้อมูลของหน่วยบริการอื่นในตำบลเดียวกัน
- **Google Cloud Console (กรณี OAuth ยังอยู่ใน Testing mode):** อย่าลืมเพิ่มอีเมลใหม่ที่ **OAuth consent screen → Audience → Test users** ด้วย

### แท็บ 2: หน่วยบริการ
- แสดงหน่วยบริการที่เปิดใช้งานจาก `thaiphc` พร้อมประเภท รหัส 9 หลัก ตำบลที่ตั้ง และหมู่บ้านที่รับผิดชอบ รายการนี้ดูได้อย่างเดียว และไม่รวม สสอ.สอง
- ค้นหาได้จากชื่อหน่วยบริการ ชื่อหมู่บ้าน หรือรหัส และเลือกดูเฉพาะตำบลได้
- หากมีหมู่บ้านที่ยังไม่มีหน่วยบริการรับผิดชอบใน `thaiphc` หน้านี้จะบอกตำบลและหมู่ที่ไว้เหนือรายการ

### แท็บ 3: บันทึกการใช้งาน (`audit_log`)
- ตารางแบ่งหน้า 50 แถว/หน้า กรองตามเหตุการณ์, คำค้นหา (`email`/`details`) และช่วงวันที่
- **แถวจากการซิงก์ (`RUN_FETCH`) ถูกซ่อนไว้ตั้งแต่แรก** เพื่อให้เห็นการใช้งานของคนก่อน หน้านี้จะบอกจำนวนแถวที่ซ่อนตามตัวกรองปัจจุบันเสมอ ถ้าต้องการดู ให้ติ๊ก **แสดงการซิงก์ด้วย** หรือเลือกเหตุการณ์ **ซิงก์ข้อมูล** ข้อมูลยังถูกบันทึกครบทุกแถว
- หน้านี้แสดงชื่อเหตุการณ์เป็นภาษาไทย ชี้ที่ชื่อเพื่อดูรหัส และชี้ที่เวลาเพื่อดูวินาที เหตุการณ์หลักที่บันทึก (ไม่มีข้อมูลส่วนบุคคลใน log):
  - `LOGIN_SUCCESS` เข้าสู่ระบบ / `LOGIN_DENIED` เข้าสู่ระบบไม่ได้
  - `VIEW_SYNC_STATUS` ดูสถานะการซิงก์ / `RUN_FETCH` ซิงก์ข้อมูล / `SYNC_REFUSED` ไม่รับไฟล์ที่มีข้อมูลลดลง
  - `VIEW_PERSONAL_DETAIL` ดูรายละเอียดประชากร ซึ่งมีเลขบัตรประชาชน ใน `/personal` (บันทึกเฉพาะ `personal_id`)
  - `ADMIN_USER_CREATE` เพิ่มบัญชี / `ADMIN_USER_UPDATE` แก้ไขบัญชี (รวมการเปิดและปิดใช้งาน) รายการเก่าของการแก้หน่วยบริการและหมู่บ้านยังเปิดดูได้

> **Emergency CLI Fallback:** หากจำเป็นต้องแก้ `users` หรือกู้สิทธิ์ `SUPER_ADMIN` ผ่าน Wrangler CLI ดูคำสั่งได้ที่ [docs/deployment.md §8](deployment.md#8-emergency-admin-cli-operations-fallback-to-admin-portal)

---

## 2. รัน Sync ข้อมูลและ Auto-Sync (`SUPER_ADMIN` เท่านั้น)

### 2.1 หน้าเว็บซิงก์ข้อมูล (`/sync` — Hybrid `colo: "BKK"`)
1. Login ด้วยบัญชี `SUPER_ADMIN` บนเครือข่ายในประเทศไทย (Cloudflare Anycast route ผ่าน `colo: "BKK"` เพื่อผ่าน Geo-IP firewall ของ `3doctor.hss.moph.go.th`)
2. เข้าหน้า **`/sync`** เลือก **ปีงบประมาณ** (ค่าเริ่มต้นคือปีงบประมาณปัจจุบัน และเลือก backfill ย้อนหลังได้ 2 ปี)
3. เลือกชุดข้อมูล:
   - **4 โมดูลประจำปีงบประมาณ:** `5 บทบาท NCDs`, `นับคาร์บ`, `คัดกรองผู้สูงอายุ` (`ELDERLY_WAIT` + `ELDERLY_OK`), หรือ **`ทุกงาน`**
   - **ทะเบียนประชากร (`PERSONAL`):** กด `ซิงก์รายชื่อ` ก่อน (`Stage 1: fetch_personal` รายชื่อทั้งหมด) แล้วจึงกด `ดึงรายละเอียด` (`Stage 2: modalPersonal` ดึง `hospcode`/3 หมอ/7 กลุ่มโรค ทำต่อจากที่ค้างไว้ได้)
   - **ดึงทะเบียนครั้งแรกทั้งหมด:** ใช้คำสั่งบนเครื่องในประเทศไทยแทนหน้าเว็บ เพราะมีจำนวนมาก: `node scripts/th-sync-runner.mjs --module PERSONAL --detail-limit 2000`
4. กลไกเบื้องหลัง:
   - **Shared Encrypted CI4 Session (`moph_upstream_session`):** Worker แคชคุกกี้ CI4 ที่เข้ารหัสด้วย AES-256-GCM ไว้ใน D1 นาน 20 นาที เพื่อให้การดึงหลายโมดูลในรอบเดียวกันใช้การ login เพียง **1 ครั้ง**
   - **Worker Proxy-Fetch + External Parse:** Worker ส่งไฟล์ `.xlsx` ดิบกลับมาโดยไม่ parse ใน Worker; Browser แปลง `.xlsx`, **ตัด `เลขบัตรประชาชน` ทิ้งก่อนส่งเสมอ** และคำนวณ SHA-256 `content_hash`
   - **Content-Hash Skip & Atomic Swap:** หากข้อมูลไม่เปลี่ยน `/api/sync/touch` เขียนเพียง 1 แถว; หากเปลี่ยนจะใช้ `stage` → `chunk` (250 แถว) → `commit` (`active_run_id` swap + `abort` อัตโนมัติหากล้มเหลว) พร้อมบันทึก snapshot รายวันลง `unit_progress_snapshots` อัตโนมัติ

### 2.2 Auto-Sync บนเครื่องในประเทศไทย (`scripts/th-sync-runner.mjs`)
ตั้งเวลาผ่าน `systemd --user` timers (ใช้ไฟล์ `~/.config/3doctor-sync/prod.env` เก็บ `WORKER_URL` และ `SYNC_RUNNER_TOKEN` เท่านั้น — ไม่มีรหัสผ่าน 3doctor บนเครื่อง):
- **รายวัน (`08:00 น. ICT`):** `3doctor-sync.timer` → `node scripts/th-sync-runner.mjs --module ALL` (เปลี่ยนปีงบประมาณอัตโนมัติทุกวันที่ 1 ต.ค. และบันทึก `unit_progress_snapshots` รายวัน)
- **รายสัปดาห์ (`วันอาทิตย์ 03:00 น. ICT`):** `3doctor-personal-sync.timer` → `node scripts/th-sync-runner.mjs --module PERSONAL --detail-limit 17000 --refresh-older-than-days 13 --detail-batch-size 15 --batch-delay-ms 1000`
  - ดึงคนใหม่และคนที่ข้อมูลในรายชื่อเปลี่ยนก่อน แล้วตามด้วยคนที่รายละเอียดเก่าที่สุด ครั้งละไม่เกิน 17,000 คำขอ (ราว 1 ชั่วโมง) โดยการลองซ้ำหลังล้มเหลวเริ่มนับใหม่ รายละเอียดของทุกคนจึงใหม่ทุก 2 สัปดาห์
  - เมื่อรีเฟรชเสร็จสมบูรณ์ ระบบบันทึกยอดรวมรายหน่วยบริการของวันนั้นลง `personal_unit_snapshots` หากยังมีผู้ที่รอดึงรายละเอียดเกินร้อยละ 1 หรือบันทึกไม่สำเร็จ จะไม่มียอดของสัปดาห์นั้น ตรวจได้จากรายการ `PERSONAL_SNAPSHOT` ในประวัติการใช้งานที่หน้า `/admin`
  - หากทะเบียนใกล้ถึง 34,000 ราย ให้เพิ่ม `--detail-limit` เพราะ 2 รอบจะไม่ครบทุกคน

การทำงานของ timer:
- **รันจาก sync checkout เท่านั้น** (`~/.local/share/3doctor-sync/app` ซึ่งมีเฉพาะ `main`) การสลับ branch ในโฟลเดอร์พัฒนาจึงไม่กระทบ Production ห้ามสลับ branch หรือแก้ไฟล์ในโฟลเดอร์นี้
- **ลองซ้ำเองเมื่อล้มเหลว** ห่างกันครั้งละ 1 ชั่วโมง
- **แจ้งเตือนบนหน้าจอ** `ซิงก์ข้อมูล 3Doctor ไม่สำเร็จ` 1 ครั้ง หลังความพยายามครั้งสุดท้ายล้มเหลว 1 ชั่วโมง หากยังไม่มีใคร login จะรอแสดงเมื่อ login
- **ทำงานได้แม้ไม่มีใคร login** เพราะเปิด lingering ไว้ แต่เครื่องต้องเปิดอยู่ หากเครื่องปิดหรือ sleep ตอนถึงเวลา ระบบจะรันให้เมื่อเครื่องกลับมา

เมื่อเห็นการแจ้งเตือน ให้ดูสาเหตุใน log แก้ไข แล้วสั่งรันใหม่ (หากเป็นรอบรายสัปดาห์ ให้ใช้ `3doctor-personal-sync` แทน `3doctor-sync`) รอบรายวันควรรันใหม่ภายในวันเดียวกัน เพราะวันที่ไม่มีการซิงก์สำเร็จจะขาดหายจากกราฟผลงานตามช่วงเวลาอย่างถาวร:
```bash
journalctl --user -u 3doctor-sync.service -n 50 --no-pager
systemctl --user reset-failed 3doctor-sync.service
systemctl --user start --no-block 3doctor-sync.service
```

**หลัง deploy Production ทุกครั้ง** ให้อัปเดต sync checkout ด้วย ดูคำสั่งติดตั้ง อัปเดต และหยุดชั่วคราวใน [docs/deployment.md §7](deployment.md#7-automated-daily-auto-sync-on-thailand-host-scriptsth-sync-runnermjs)

#### เมื่อระบบไม่บันทึกไฟล์ใหม่เพราะแถวหายไปมาก

หากไฟล์จากต้นทางมีแถวไม่ถึงครึ่งของข้อมูลที่ใช้อยู่ (และข้อมูลที่ใช้อยู่มีตั้งแต่ 100 แถว) ระบบจะไม่บันทึกไฟล์นั้นและใช้ข้อมูลเดิมต่อ สถานะในหน้า `/sync` จะบอกจำนวนแถวทั้งสองค่า และประวัติการใช้งานจะมีรายการ `SYNC_REFUSED` ([ADR-0024](adr/0024-work-by-period-and-shrunken-source-files.md))

1. ปกติไม่ต้องทำอะไร เพราะ Auto-Sync จะลองใหม่ทุก 1 ชั่วโมง หรือกดซิงก์ใหม่ในหน้า `/sync` ก็ได้
2. หากยังเป็นเหมือนเดิม ให้เปิดรายงานเดียวกันในระบบ 3 หมอ แล้วเทียบจำนวนรายการ
3. หากต้นทางมีข้อมูลเท่านั้นจริง ให้รับไฟล์นั้นด้วยคำสั่งนี้ (ห้ามใส่ `--accept-fewer-rows` ใน systemd units):
   ```bash
   node scripts/th-sync-runner.mjs --module ELDERLY_WAIT --year 2570 --accept-fewer-rows
   ```

### 2.3 ผลคัดกรองผู้สูงอายุอยู่ในหน่วยบริการใด

ไฟล์ผลคัดกรองไม่ได้ระบุหน่วยบริการ ระบบจึงหาให้ตามลำดับนี้ และใช้ขั้นแรกที่พบ ([ADR-0023](adr/0023-source-data-is-read-only-and-unit-scope-of-screening-results.md)):

1. หน่วยบริการของผู้คัดกรอง ตามรายชื่อ อสม. ในข้อมูล NCDs
2. หน่วยบริการของผู้คัดกรอง ตามชื่อหมอคนที่ 1 ในทะเบียนประชากร
3. หน่วยบริการที่ดูแลหมู่บ้านของผู้สูงอายุ ตามทะเบียนประชากร โดยชื่อและตำบลต้องตรงกัน และทุกคนที่ชื่อตรงกันต้องอยู่ในหน่วยบริการเดียวกัน
4. หน่วยบริการเพียงแห่งเดียวของตำบลนั้น ขั้นนี้ไม่ใช้กับผู้คัดกรองที่มีชื่ออยู่ในสองหน่วยบริการ

หากหาไม่ได้หรือมีสองหน่วยบริการที่เป็นไปได้ ระบบจะไม่เดา ผลนั้นจะแสดงเป็น `ยังไม่ระบุหน่วยบริการ` และเห็นได้เฉพาะบัญชีระดับอำเภอ

บัญชีหน่วยบริการเห็นผลคัดกรองของหน่วยตนเองครบทุกรายการ แม้ตำบลในไฟล์จะอยู่นอกพื้นที่ของหน่วย

### 2.4 จับคู่หน่วยบริการใหม่ (Forced Re-Resolve)

ข้อมูลผู้สูงอายุที่คัดกรองแล้ว (`ELDERLY_OK`) จับคู่หน่วยบริการตอนนำข้อมูลเข้า หากไฟล์ต้นทางไม่เปลี่ยน Content-Hash Skip จะข้ามการเขียนข้อมูล ผลจับคู่เดิมจึงคงอยู่ แม้ทะเบียนประชากรหรือ `units.hospcode9` จะครบถ้วนขึ้นแล้ว ใช้ `--force` เพื่อนำข้อมูลชุดเดิมเข้าใหม่และจับคู่อีกครั้ง

1. เปิด `/admin` → `หน่วยบริการ` แล้วดูว่ามีหน่วยใดยังไม่มี `hospcode9` หรือไม่ เพราะการจับคู่ผู้คัดกรองผ่านทะเบียนประชากรอาศัยรหัสนี้ หากไม่มี ให้แก้ที่ `thaiphc` แล้วนำเข้าพื้นที่ใหม่ (สคริปต์ไม่ได้ตรวจขั้นตอนนี้ให้)
2. จดจำนวน `ยังไม่ระบุหน่วยบริการ` ของปีงบประมาณนั้นไว้
3. รันบน Staging ก่อน ตรวจผลแล้วจึงรันบน Production ทีละปีงบประมาณ (ตั้งค่า `WORKER_URL` และ `SYNC_RUNNER_TOKEN` ตาม [docs/deployment.md §7.1](deployment.md#71-จับคู่หน่วยบริการใหม่-forced-re-resolve)):
   ```bash
   node scripts/th-sync-runner.mjs --module ELDERLY_OK --year 2569 --force
   node scripts/th-sync-runner.mjs --module ELDERLY_OK --year 2570 --force
   ```
4. เทียบจำนวน `ยังไม่ระบุหน่วยบริการ` กับค่าที่จดไว้อีกครั้ง

ข้อควรรู้:
- **ระบุ `--year` ทุกครั้ง** เพราะการตรวจปีอัตโนมัติเลือกเฉพาะปีงบประมาณปัจจุบัน
- **ไม่จับคู่ใหม่ให้ปีก่อน 2569** เพราะทะเบียนประชากรแสดงสังกัดปัจจุบัน อาจจับคู่ข้อมูลเก่าผิดหน่วย
- **หลังนำเข้าพื้นที่จาก `thaiphc` ใหม่ ให้รันขั้นตอนนี้ด้วย** หากการนำเข้านั้นเปลี่ยนหน่วยบริการหรือหมู่บ้าน เพราะสคริปต์นำเข้าพื้นที่ไม่แก้หน่วยของผลคัดกรองที่บันทึกไว้แล้ว
- เวลาอัปเดตล่าสุดและ snapshot ความก้าวหน้าของวันนั้นจะเปลี่ยน แม้ข้อมูลต้นทางไม่เปลี่ยน และ audit log ไม่ได้ระบุว่าเป็นการรันแบบ `--force`
- **ห้ามใส่ `--force` ใน systemd units**
- `--force` ใช้กับ `NCDS`, `CARB`, `ELDERLY_WAIT`, `ELDERLY_OK` หรือ `ELDERLY` เท่านั้น หากต้องการดึงรายละเอียดทะเบียนประชากรใหม่ให้ใช้ `--force-refresh` คู่กับ `--module PERSONAL_DETAIL`

---

## 3. โครงสร้างฐานข้อมูล Cloudflare D1 (18 ตาราง — `migrations/0001` – `0010`)

- **ตารางปฏิบัติการและสิทธิ์ (8 ตาราง):** `users`, `units`, `audit_log`, `oauth_states`, `sessions` (SHA-256 `token_hash`), `sync_runs`, `sync_meta`, `moph_upstream_session` (AES-256-GCM)
- **ตารางข้อมูลพื้นที่อำเภอสอง (2 ตาราง):** `subdistricts` (8 ตำบล `540601`–`540608`), `villages` (85 หมู่บ้าน ผูก `unit_code` 1:1)
- **ตารางข้อมูลประจำปีงบประมาณ (4 ตาราง, `WITHOUT ROWID`, เก็บถาวร `2565..2650`):** `ncds_records`, `carb_records`, `elderly_wait_records` (มี SQL `CHECK` ห้ามมี `เลขบัตรประชาชน`), `elderly_ok_records` (normalized columns; หน่วยบริการจับคู่ตาม [ADR-0023](adr/0023-source-data-is-read-only-and-unit-scope-of-screening-results.md)) — ทุกตารางมี composite read index `idx_*_run_unit_tambon` (`0007`) สำหรับ Paid D1
- **ตารางผลงานรายวัน (1 ตาราง, Zero-PII):** `unit_progress_snapshots` (`0008` และ `0009` ซึ่งเพิ่มจำนวน อสม. ที่ทำแต่ละบทบาทและจำนวนประชาชน)
- **ตารางยอดรวมทะเบียนรายสัปดาห์ (1 ตาราง, Zero-PII):** `personal_unit_snapshots` (`0010`) เก็บจำนวนคนรายหน่วยบริการเมื่อการรีเฟรชทะเบียนประจำสัปดาห์เสร็จสมบูรณ์ ยังไม่มีหน้าใดแสดงข้อมูลนี้ ([ADR-0022](adr/0022-weekly-registry-snapshots.md))
- **ตารางทะเบียนประชากร (2 ตาราง, Non-Fiscal-Year):** `personal_records` (AES-256-GCM `cid_encrypted` / `doctor1_cid_encrypted` + `cid_masked` + `cid_hmac`), `personal_sync_meta`

---

## 4. การ Deploy อย่างปลอดภัย (Fail-Closed)

ใช้คำสั่งที่มี deploy guard เสมอ (ห้ามรัน `wrangler deploy` ตรง ๆ หลัง `pnpm build` เปล่า):

```bash
pnpm verify
gitleaks dir . --redact=100

# หากมี migration ใหม่ ต้องรัน migration ก่อน deploy เสมอ
pnpm exec wrangler d1 migrations apply DB --remote --env staging
pnpm deploy:staging

# หลังทดสอบ Staging ผ่าน
pnpm exec wrangler d1 migrations apply DB --remote --env production
pnpm deploy:production

# จากนั้นอัปเดต sync checkout บนเครื่องที่รัน Auto-Sync (docs/deployment.md §7)
```

---

## 5. ปัญหาที่พบบ่อย + วิธีแก้

- **"user not authorized" / "user inactive":** ตรวจบัญชีและสถานะ `active` ใน `/admin` แท็บ `ผู้ใช้งาน`
- **"Access blocked: App not verified":** เพิ่มอีเมลใน Google Cloud Console → OAuth consent screen → Test users
- **"Login ผ่าน แต่เห็น 0 แถว":** ตรวจว่าเลือกปีงบประมาณที่มีข้อมูล และบัญชี `UNIT_ADMIN`/`STAFF` มีการผูก `หน่วยบริการ` ใน `/admin` แล้วหรือไม่
- **"ซิงก์จากหน้าเว็บไม่สำเร็จ (`colo != BKK` หรือ login fail)":** ตรวจว่าปิด VPN ต่างประเทศแล้ว และตรวจสอบ Worker Secrets (`LOGIN_PID`, `LOGIN_PASSWORD`, `PERSONAL_PII_KEY`) หรือเช็กตาราง `sync_runs`:
  ```bash
  pnpm exec wrangler d1 execute DB --remote --env production \
    --command "SELECT run_id, budget_year, module_key, status, received_rows, expected_rows, colo, error_message, started_at FROM sync_runs ORDER BY started_at DESC LIMIT 20;"
  ```
- **"403 CSRF_REJECTED":** ให้ผู้ใช้เปิดผ่านโดเมนจริงของ Worker โดยตรงและ reload หน้าเว็บ
- **ตรวจสถานะ Auto-Sync timers บนเครื่อง Linux:**
  ```bash
  systemctl --user list-timers '3doctor*'
  journalctl --user -u 3doctor-sync.service -n 50 --no-pager
  journalctl --user -u 3doctor-personal-sync.service -n 50 --no-pager
  ```
- **"แก้หรือลบข้อมูลผิด ต้องการย้อนกลับ":** หยุดซิงก์ แล้วใช้ Time Travel ย้อนได้ไม่เกิน 30 วัน ตาม [docs/deployment.md §10.1](deployment.md#101-restore-with-time-travel) การย้อนจะทับข้อมูลทั้งฐาน จึงต้องให้ผู้ดูแลอนุมัติก่อน หากเกิน 30 วันหรือฐานข้อมูลหาย ใช้ไฟล์สำรองตาม [§10.3](deployment.md#103-restore-from-an-export)

---

## 6. งาน Admin ประจำ

### รายสัปดาห์
- ตรวจ `/admin` แท็บ `บันทึกการใช้งาน` (ดูว่า `เข้าสู่ระบบไม่ได้` หรือ `ดูรายละเอียดประชากร` มีมากผิดปกติหรือไม่)
- ตรวจสถานะ `3doctor-sync.timer` และ `3doctor-personal-sync.timer` และดูใน `/admin` แท็บ `หน่วยบริการ` ว่ามีหมู่บ้านที่ยังไม่มีหน่วยบริการรับผิดชอบหรือไม่

### รายเดือน
- สำรองข้อมูล D1 แบบเข้ารหัสตาม [docs/deployment.md §10.2](deployment.md#102-monthly-encrypted-export) ทำช่วงเย็นนอกเวลาทำงาน เพราะระหว่าง export ผู้ใช้จะเปิดข้อมูลไม่ได้ชั่วคราว แล้วคัดลอกไปเก็บบนดิสก์ออฟไลน์อีก 1 ชุด เก็บย้อนหลัง 12 เดือน
  - **ห้าม export ลงดิสก์โดยไม่เข้ารหัส** เพราะไฟล์มีชื่อ ที่อยู่ และข้อมูลสุขภาพ
  - เก็บรหัสผ่านของไฟล์สำรอง และสำเนา `PERSONAL_PII_KEY` แยกจากไฟล์สำรอง หากไม่มี key นี้จะอ่านเลขบัตรประชาชนในไฟล์สำรองไม่ได้
- ทบทวนและปิดสิทธิ์บัญชีที่ไม่ได้ใช้งานแล้วใน `/admin` และ Google Cloud Console

---

## เอกสารที่เกี่ยวข้อง

- [docs/deployment.md](deployment.md) — คู่มือ Provision D1, Secrets, Migrations, Deploy Guard และ Systemd Timers
- [scripts/rollout-wizard.sh](../scripts/rollout-wizard.sh) — Interactive Rollout Wizard
- [docs/USER_GUIDE.md](USER_GUIDE.md) — คู่มือสำหรับผู้ใช้งานทั่วไป
- [docs/MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) — แผนการทดสอบอัตโนมัติและ Manual QA
- [PRODUCT.md](../PRODUCT.md) | [DESIGN.md](../DESIGN.md) | [GLOSSARY.md](../GLOSSARY.md) | [docs/adr/](adr/)
