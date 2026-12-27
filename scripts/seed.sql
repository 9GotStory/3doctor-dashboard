-- 100% SYNTHETIC local development seed for Cloudflare D1 (zero real PII/emails/IDs).
-- Safe to run repeatedly via `pnpm db:prepare:local` (migrations + this file). The upserts fill
-- unit columns on rows that were seeded before migration 0006 added them.
-- 2569 is the main year; 2568 holds different results so the year comparison shows ▲ and ▼.

INSERT OR IGNORE INTO users (email, tambon, role, active, unit_code, notes) VALUES
  ('admin@example.test', '', 'SUPER_ADMIN', 1, '00000', 'Synthetic SUPER_ADMIN fixture'),
  ('district-admin@example.test', '', 'ADMIN', 1, '00000', 'Synthetic district ADMIN fixture'),
  ('unit-head@example.test', 'บ้านกลาง', 'UNIT_ADMIN', 1, '00588', 'Synthetic UNIT_ADMIN fixture'),
  ('staff@example.test', 'บ้านกลาง,บ้านหนุน', 'STAFF', 1, '00588', 'Synthetic multi-tambon STAFF fixture'),
  ('unscoped@example.test', '', 'STAFF', 1, '', 'Synthetic fail-closed no-tambon STAFF fixture'),
  ('inactive@example.test', 'บ้านกลาง', 'STAFF', 0, '00588', 'Synthetic disabled user fixture');

INSERT OR IGNORE INTO units (code, name, tambon, hospcode9, legacy_5digit_code, service_type, subdistrict_code, active) VALUES
  ('00588', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง', 'บ้านกลาง', 'GA0000588', '00588', 'ศูนย์บริการสาธารณสุข อปท.', '540602', 1),
  ('00589', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนุน', 'บ้านหนุน', 'GA0000589', '00589', 'ศูนย์บริการสาธารณสุข อปท.', '540601', 1),
  ('00590', 'สถานีอนามัยเฉลิมพระเกียรติตำบลเตาปูน', 'เตาปูน', 'GA0000590', '00590', 'ศูนย์บริการสาธารณสุข อปท.', '540604', 1)
ON CONFLICT (code) DO UPDATE SET
  hospcode9 = excluded.hospcode9, legacy_5digit_code = excluded.legacy_5digit_code,
  service_type = excluded.service_type, subdistrict_code = excluded.subdistrict_code
  WHERE units.hospcode9 = '';

INSERT OR IGNORE INTO villages (code, village_code_8digit, subdistrict_code, tambon, village_no, name_th, unit_code, is_primary_location, active) VALUES
  ('540602001', '54060201', '540602', 'บ้านกลาง', 1, 'บ้านกลางเหนือ', '00588', 1, 1),
  ('540601001', '54060101', '540601', 'บ้านหนุน', 1, 'บ้านหนุนใต้', '00589', 1, 1),
  ('540604003', '54060403', '540604', 'เตาปูน', 3, 'บ้านเตาปูน', '00590', 1, 1);

INSERT OR IGNORE INTO sync_runs (
  run_id, budget_year, module_key, status, content_hash,
  expected_rows, received_rows, actor_email, source, colo, finished_at
) VALUES
  ('seed-run-2569-ncds', '2569', 'NCDS', 'committed', 'seed-hash-2569-ncds', 2, 2, 'admin@example.test', 'import', 'BKK', '2026-09-30T10:00:00Z'),
  ('seed-run-2569-carb', '2569', 'CARB', 'committed', 'seed-hash-2569-carb', 2, 2, 'admin@example.test', 'import', 'BKK', '2026-09-30T10:01:00Z'),
  ('seed-run-2569-wait', '2569', 'ELDERLY_WAIT', 'committed', 'seed-hash-2569-wait', 2, 2, 'admin@example.test', 'import', 'BKK', '2026-09-30T10:02:00Z'),
  ('seed-run-2569-ok', '2569', 'ELDERLY_OK', 'committed', 'seed-hash-2569-ok', 2, 2, 'admin@example.test', 'import', 'BKK', '2026-09-30T10:03:00Z'),
  ('seed-run-2568-ncds', '2568', 'NCDS', 'committed', 'seed-hash-2568-ncds', 3, 3, 'admin@example.test', 'import', 'BKK', '2025-09-30T10:00:00Z'),
  ('seed-run-2568-carb', '2568', 'CARB', 'committed', 'seed-hash-2568-carb', 3, 3, 'admin@example.test', 'import', 'BKK', '2025-09-30T10:01:00Z'),
  ('seed-run-2568-wait', '2568', 'ELDERLY_WAIT', 'committed', 'seed-hash-2568-wait', 1, 1, 'admin@example.test', 'import', 'BKK', '2025-09-30T10:02:00Z'),
  ('seed-run-2568-ok', '2568', 'ELDERLY_OK', 'committed', 'seed-hash-2568-ok', 2, 2, 'admin@example.test', 'import', 'BKK', '2025-09-30T10:03:00Z');

INSERT OR IGNORE INTO sync_meta (
  budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_run, last_status
) VALUES
  ('2569', 'NCDS', 'seed-run-2569-ncds', 'seed-hash-2569-ncds', 2, '30/09/2569 17:00', '30/09/2569 17:00:00', '✅ สำเร็จ — 2 แถว'),
  ('2569', 'CARB', 'seed-run-2569-carb', 'seed-hash-2569-carb', 2, '30/09/2569 17:01', '30/09/2569 17:01:00', '✅ สำเร็จ — 2 แถว'),
  ('2569', 'ELDERLY_WAIT', 'seed-run-2569-wait', 'seed-hash-2569-wait', 2, '30/09/2569 17:02', '30/09/2569 17:02:00', '✅ สำเร็จ — 2 แถว'),
  ('2569', 'ELDERLY_OK', 'seed-run-2569-ok', 'seed-hash-2569-ok', 2, '30/09/2569 17:03', '30/09/2569 17:03:00', '✅ สำเร็จ — 2 แถว'),
  ('2568', 'NCDS', 'seed-run-2568-ncds', 'seed-hash-2568-ncds', 3, '30/09/2568 17:00', '30/09/2568 17:00:00', '✅ สำเร็จ — 3 แถว'),
  ('2568', 'CARB', 'seed-run-2568-carb', 'seed-hash-2568-carb', 3, '30/09/2568 17:01', '30/09/2568 17:01:00', '✅ สำเร็จ — 3 แถว'),
  ('2568', 'ELDERLY_WAIT', 'seed-run-2568-wait', 'seed-hash-2568-wait', 1, '30/09/2568 17:02', '30/09/2568 17:02:00', '✅ สำเร็จ — 1 แถว'),
  ('2568', 'ELDERLY_OK', 'seed-run-2568-ok', 'seed-hash-2568-ok', 2, '30/09/2568 17:03', '30/09/2568 17:03:00', '✅ สำเร็จ — 2 แถว');

INSERT OR IGNORE INTO ncds_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES
  ('2569', 'seed-run-2569-ncds', 0, 'บ้านกลาง', '00588', '{"คำนำหน้า":"นาง","ชื่อ-นามสกุล":"ทดสอบ หนึ่ง","ตำบล":"บ้านกลาง","สังกัดหน่วยบริการ":"โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง","สถานะการคัดกรองตนเอง":"ดำเนินการสำเร็จ","สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป":"ดำเนินการสำเร็จ (10 คน)","สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ":"ดำเนินการสำเร็จ","สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)":"ดำเนินการสำเร็จ","สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่":"ดำเนินการสำเร็จ","สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน":"ดำเนินการสำเร็จ"}'),
  ('2569', 'seed-run-2569-ncds', 1, 'บ้านหนุน', '00589', '{"คำนำหน้า":"นาย","ชื่อ-นามสกุล":"ทดสอบ สอง","ตำบล":"บ้านหนุน","สังกัดหน่วยบริการ":"โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนุน","สถานะการคัดกรองตนเอง":"ดำเนินการสำเร็จ","สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป":"ยังไม่ดำเนินการ","สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ":"ยังไม่ดำเนินการ","สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)":"ยังไม่ดำเนินการ","สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่":"ยังไม่ดำเนินการ","สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน":"ยังไม่ดำเนินการ"}'),
  ('2568', 'seed-run-2568-ncds', 0, 'บ้านกลาง', '00588', '{"คำนำหน้า":"นาง","ชื่อ-นามสกุล":"ทดสอบ หนึ่ง","ตำบล":"บ้านกลาง","สังกัดหน่วยบริการ":"โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง","สถานะการคัดกรองตนเอง":"ดำเนินการสำเร็จ","สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป":"ดำเนินการสำเร็จ","สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ":"ดำเนินการสำเร็จ","สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)":"ยังไม่ดำเนินการ","สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่":"ยังไม่ดำเนินการ","สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน":"ยังไม่ดำเนินการ"}'),
  ('2568', 'seed-run-2568-ncds', 1, 'บ้านหนุน', '00589', '{"คำนำหน้า":"นาย","ชื่อ-นามสกุล":"ทดสอบ สอง","ตำบล":"บ้านหนุน","สังกัดหน่วยบริการ":"โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนุน","สถานะการคัดกรองตนเอง":"ดำเนินการสำเร็จ","สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป":"ดำเนินการสำเร็จ","สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ":"ดำเนินการสำเร็จ","สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)":"ยังไม่ดำเนินการ","สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่":"ยังไม่ดำเนินการ","สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน":"ยังไม่ดำเนินการ"}'),
  ('2568', 'seed-run-2568-ncds', 2, 'เตาปูน', '00590', '{"คำนำหน้า":"นาง","ชื่อ-นามสกุล":"ทดสอบ สาม","ตำบล":"เตาปูน","สังกัดหน่วยบริการ":"สถานีอนามัยเฉลิมพระเกียรติตำบลเตาปูน","สถานะการคัดกรองตนเอง":"ดำเนินการสำเร็จ","สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป":"ยังไม่ดำเนินการ","สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ":"ยังไม่ดำเนินการ","สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)":"ยังไม่ดำเนินการ","สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่":"ยังไม่ดำเนินการ","สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน":"ยังไม่ดำเนินการ"}')
ON CONFLICT (sync_run_id, tambon, row_index) DO UPDATE SET unit_code = excluded.unit_code;

INSERT OR IGNORE INTO carb_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES
  ('2569', 'seed-run-2569-carb', 0, 'บ้านกลาง', '00588', '{"คำนำหน้า":"นาง","ชื่อ-นามสกุล":"ทดสอบ หนึ่ง","ตำบล":"บ้านกลาง","สังกัดหน่วยบริการ":"โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง","สถานะนับคาร์บตนเอง":"ดำเนินการสำเร็จ","สถานะนับคาร์บประชาชน":"ดำเนินการสำเร็จ (5 คน)"}'),
  ('2569', 'seed-run-2569-carb', 1, 'บ้านหนุน', '00589', '{"คำนำหน้า":"นาย","ชื่อ-นามสกุล":"ทดสอบ สอง","ตำบล":"บ้านหนุน","สังกัดหน่วยบริการ":"โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนุน","สถานะนับคาร์บตนเอง":"ดำเนินการสำเร็จ","สถานะนับคาร์บประชาชน":"ยังไม่ดำเนินการ"}'),
  ('2568', 'seed-run-2568-carb', 0, 'บ้านกลาง', '00588', '{"คำนำหน้า":"นาง","ชื่อ-นามสกุล":"ทดสอบ หนึ่ง","ตำบล":"บ้านกลาง","สังกัดหน่วยบริการ":"โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง","สถานะนับคาร์บตนเอง":"ดำเนินการสำเร็จ","สถานะนับคาร์บประชาชน":"ยังไม่ดำเนินการ"}'),
  ('2568', 'seed-run-2568-carb', 1, 'บ้านหนุน', '00589', '{"คำนำหน้า":"นาย","ชื่อ-นามสกุล":"ทดสอบ สอง","ตำบล":"บ้านหนุน","สังกัดหน่วยบริการ":"โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนุน","สถานะนับคาร์บตนเอง":"ดำเนินการสำเร็จ","สถานะนับคาร์บประชาชน":"ดำเนินการสำเร็จ"}'),
  ('2568', 'seed-run-2568-carb', 2, 'เตาปูน', '00590', '{"คำนำหน้า":"นาง","ชื่อ-นามสกุล":"ทดสอบ สาม","ตำบล":"เตาปูน","สังกัดหน่วยบริการ":"สถานีอนามัยเฉลิมพระเกียรติตำบลเตาปูน","สถานะนับคาร์บตนเอง":"ดำเนินการสำเร็จ","สถานะนับคาร์บประชาชน":"ดำเนินการสำเร็จ"}')
ON CONFLICT (sync_run_id, tambon, row_index) DO UPDATE SET unit_code = excluded.unit_code;

-- เลขบัตรประชาชน only as the source masks it (ADR-0027). No page may show it.
INSERT OR IGNORE INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES
  ('2569', 'seed-run-2569-wait', 0, 'บ้านกลาง', '00588', '{"ลำดับ":1,"เลขบัตรประชาชน":"11111111XXXXX","คำนำหน้า":"นาย","ชื่อ-นามสกุล":"ตัวอย่าง รอคัดกรองหนึ่ง","อายุ (ปี)":68,"หมู่ที่":"1","ตำบล":"บ้านกลาง","อำเภอ":"สอง","จังหวัด":"แพร่","อสม.รับผิดชอบ":"ทดสอบ หนึ่ง"}'),
  ('2569', 'seed-run-2569-wait', 1, 'เตาปูน', '00590', '{"ลำดับ":2,"เลขบัตรประชาชน":"00000000XXXXX","คำนำหน้า":"นาง","ชื่อ-นามสกุล":"ตัวอย่าง รอคัดกรองสอง","อายุ (ปี)":74,"หมู่ที่":"3","ตำบล":"เตาปูน","อำเภอ":"สอง","จังหวัด":"แพร่","อสม.รับผิดชอบ":"ทดสอบ สาม"}'),
  ('2568', 'seed-run-2568-wait', 0, 'บ้านหนุน', '00589', '{"ลำดับ":1,"คำนำหน้า":"นาย","ชื่อ-นามสกุล":"ตัวอย่าง คัดกรองสอง","อายุ (ปี)":76,"หมู่ที่":"1","ตำบล":"บ้านหนุน","อำเภอ":"สอง","จังหวัด":"แพร่","อสม.รับผิดชอบ":"ทดสอบ สอง"}')
ON CONFLICT (sync_run_id, tambon, row_index) DO UPDATE SET unit_code = excluded.unit_code;

INSERT OR IGNORE INTO elderly_ok_records (
  budget_year, sync_run_id, row_index, tambon, unit_code, prefix, full_name, birth_year_be,
  summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9
) VALUES
  ('2569', 'seed-run-2569-ok', 0, 'บ้านกลาง', '00588', 'นาง', 'ตัวอย่าง คัดกรองหนึ่ง', '2498', 'ปกติ', 'ทดสอบ หนึ่ง', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ'),
  ('2569', 'seed-run-2569-ok', 1, 'บ้านหนุน', '00589', 'นาย', 'ตัวอย่าง คัดกรองสอง', '2492', 'เสี่ยง', 'ทดสอบ สอง', 'ปกติ', 'เสี่ยง', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'เสี่ยง'),
  ('2568', 'seed-run-2568-ok', 0, 'บ้านกลาง', '00588', 'นาง', 'ตัวอย่าง คัดกรองหนึ่ง', '2498', 'ปกติ', 'ทดสอบ หนึ่ง', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ'),
  ('2568', 'seed-run-2568-ok', 1, 'เตาปูน', '00590', 'นาง', 'ตัวอย่าง รอคัดกรองสอง', '2495', 'เสี่ยง', 'ทดสอบ สาม', 'ปกติ', 'ปกติ', 'เสี่ยง', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ')
ON CONFLICT (sync_run_id, tambon, row_index) DO UPDATE SET unit_code = excluded.unit_code;

-- Daily progress for the ผลงานตามช่วงเวลา card, 1 to 300 days before the end of fiscal year 2569;
-- the last day matches the 2569 rows above. The fixed captured_at marks seeded rows: each run
-- replaces only those, and a date that already has a real local capture is skipped.
DELETE FROM unit_progress_snapshots WHERE captured_at = '2000-01-01T00:00:00Z';

WITH seed (
  days_ago, unit_code, ncds_total, ncds_percent, carb_total, carb_percent, normal, risk, wait
) AS (
  VALUES
    (300, '00588', 1, 0, 1, 0, 0, 0, 2), (300, '00589', 1, 0, 1, 0, 0, 0, 1), (300, '00590', 0, 0, 0, 0, 0, 0, 1),
    (240, '00588', 1, 16.7, 1, 0, 0, 0, 2), (240, '00589', 1, 0, 1, 0, 0, 0, 1), (240, '00590', 0, 0, 0, 0, 0, 0, 1),
    (180, '00588', 1, 33.3, 1, 0, 0, 0, 2), (180, '00589', 1, 0, 1, 0, 0, 0, 1), (180, '00590', 0, 0, 0, 0, 0, 0, 1),
    (120, '00588', 1, 50, 1, 50, 0, 0, 2), (120, '00589', 1, 0, 1, 0, 0, 0, 1), (120, '00590', 0, 0, 0, 0, 0, 0, 1),
    (80, '00588', 1, 50, 1, 50, 0, 0, 2), (80, '00589', 1, 16.7, 1, 0, 0, 0, 1), (80, '00590', 0, 0, 0, 0, 0, 0, 1),
    (60, '00588', 1, 66.7, 1, 50, 1, 0, 1), (60, '00589', 1, 16.7, 1, 0, 0, 0, 1), (60, '00590', 0, 0, 0, 0, 0, 0, 1),
    (40, '00588', 1, 66.7, 1, 50, 1, 0, 1), (40, '00589', 1, 16.7, 1, 50, 0, 0, 1), (40, '00590', 0, 0, 0, 0, 0, 0, 1),
    (22, '00588', 1, 83.3, 1, 50, 1, 0, 1), (22, '00589', 1, 16.7, 1, 50, 0, 0, 1), (22, '00590', 0, 0, 0, 0, 0, 0, 1),
    (15, '00588', 1, 83.3, 1, 100, 1, 0, 1), (15, '00589', 1, 16.7, 1, 50, 0, 0, 1), (15, '00590', 0, 0, 0, 0, 0, 0, 1),
    (8, '00588', 1, 100, 1, 100, 1, 0, 1), (8, '00589', 1, 16.7, 1, 50, 0, 1, 0), (8, '00590', 0, 0, 0, 0, 0, 0, 1),
    (1, '00588', 1, 100, 1, 100, 1, 0, 1), (1, '00589', 1, 16.7, 1, 50, 0, 1, 0), (1, '00590', 0, 0, 0, 0, 0, 0, 1)
), dated AS (
  SELECT *, date('2026-09-30', '-' || days_ago || ' days') AS snapshot_date FROM seed
)
INSERT INTO unit_progress_snapshots (
  budget_year, snapshot_date, unit_code, ncds_total, ncds_avg_percent, carb_total, carb_avg_percent,
  elderly_screened, elderly_normal, elderly_risk, elderly_wait,
  elderly_coverage_percent, elderly_risk_percent, ncds_not_started, carb_not_started, captured_at
)
SELECT
  '2569', snapshot_date, unit_code, ncds_total, ncds_percent, carb_total, carb_percent,
  normal + risk, normal, risk, wait,
  round(100.0 * (normal + risk) / (normal + risk + wait), 1),
  coalesce(round(100.0 * risk / (normal + risk), 1), 0),
  CASE WHEN ncds_total > 0 THEN ncds_total - (ncds_percent > 0) END,
  CASE WHEN carb_total > 0 THEN carb_total - (carb_percent > 0) END,
  '2000-01-01T00:00:00Z'
FROM dated
WHERE NOT EXISTS (
  SELECT 1 FROM unit_progress_snapshots AS captured
  WHERE captured.budget_year = '2569' AND captured.snapshot_date = dated.snapshot_date
);

-- National ID ciphertext stays empty: local development has no PERSONAL_PII_KEY by default.
INSERT OR IGNORE INTO personal_records (
  personal_id, cid_masked, list_status, hospcode, prefix, first_name, last_name, sex,
  birth_day, birth_month, birth_year_be, address, moo, tambon, amphoe, changwat,
  doctor1_name, doctor2_name, doctor3_name, elderly_group, osk_status, diseases_json,
  is_active, list_synced_at, detail_synced_at
) VALUES
  ('900001', '1-1111-1111X-XX-X', 'ดำเนินการแล้ว', 'GA0000588', 'นาง', 'ตัวอย่าง', 'ติดเตียง', 'หญิง', '1', '1', '2485', '1', '1', 'บ้านกลาง', 'สอง', 'แพร่', 'ทดสอบ หนึ่ง', 'ทดสอบ หมอสอง', 'ทดสอบ หมอสาม', 'กลุ่มติดเตียง', 'เป็นสมาชิก', '["โรคเบาหวาน","โรคความดันโลหิตสูง"]', 1, '2026-09-30T10:00:00Z', '2026-09-30T10:05:00Z'),
  ('900002', '1-1111-1112X-XX-X', 'ดำเนินการแล้ว', 'GA0000588', 'นาย', 'ตัวอย่าง', 'ติดบ้าน', 'ชาย', '2', '2', '2490', '2', '1', 'บ้านกลาง', 'สอง', 'แพร่', 'ทดสอบ หนึ่ง', '', 'ทดสอบ หมอสาม', 'กลุ่มติดบ้าน', 'ไม่เป็นสมาชิก', '["โรคเบาหวาน"]', 1, '2026-09-30T10:00:00Z', '2026-09-30T10:05:00Z'),
  ('900003', '1-1111-1113X-XX-X', 'ดำเนินการแล้ว', 'GA0000589', 'นาง', 'ตัวอย่าง', 'ติดสังคม', 'หญิง', '3', '3', '2495', '3', '1', 'บ้านหนุน', 'สอง', 'แพร่', 'ทดสอบ สอง', 'ทดสอบ หมอสอง', '', 'กลุ่มติดสังคม', 'เป็นสมาชิก', '["ไม่ทราบ / ไม่ระบุ"]', 1, '2026-09-30T10:00:00Z', '2026-09-30T10:05:00Z'),
  ('900004', '1-1111-1114X-XX-X', 'ดำเนินการแล้ว', 'GA0000590', 'นาย', 'ตัวอย่าง', 'วัยทำงาน', 'ชาย', '4', '4', '2530', '4', '3', 'เตาปูน', 'สอง', 'แพร่', '', 'ทดสอบ หมอสอง', 'ทดสอบ หมอสาม', 'ไม่ระบุ / ไม่ใช่ผู้สูงอายุ', 'ไม่เป็นสมาชิก', '["โรคความดันโลหิตสูง"]', 1, '2026-09-30T10:00:00Z', '2026-09-30T10:05:00Z'),
  ('900005', '1-1111-1115X-XX-X', 'ยังไม่ดำเนินการ', '', 'นาย', 'ตัวอย่าง', 'รอรายละเอียด', '', '', '', '', '', '', 'เตาปูน', 'สอง', 'แพร่', '', '', '', '', '', '[]', 1, '2026-09-30T10:00:00Z', NULL);

-- Migration 0002 creates the single row; fill it only while no real local sync has run.
UPDATE personal_sync_meta SET
  records_total = 5, active_count = 5, detail_synced_count = 4,
  last_list_sync_at = '30/09/2569 17:04', last_detail_sync_at = '30/09/2569 17:05',
  last_status = '✅ สำเร็จ — 5 ราย', last_colo = 'BKK'
WHERE id = 1 AND last_status = 'unknown';

INSERT OR IGNORE INTO audit_log (id, timestamp_ict, email, scope, action, details) VALUES
  (1, '2026-09-30 17:03:00', 'admin@example.test', 'ALL', 'SEED_LOCAL', 'Synthetic local seed initialized');
