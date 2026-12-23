-- 3Doctor Dashboard v6.2.0 — Phase 2 Admin Portal, Song District Area Master Data & Service-Unit Scoping (ADR-0009, #28)
--
-- Changes:
--   1. Add `subdistricts` (8 canonical Song District 5406 subdistricts) and `villages`
--      (85 villages mapped 1:1 to responsible service units).
--   2. Extend `units` with `legacy_5digit_code`, `service_type`, `subdistrict_code`, `notes`.
--   3. Add `unit_code TEXT NOT NULL DEFAULT ''` to all 4 WITHOUT ROWID dataset tables
--      (`ncds_records`, `carb_records`, `elderly_wait_records`, `elderly_ok_records`)
--      with ZERO extra secondary indexes so D1 Free Tier write cost stays strictly 1 write/row.

CREATE TABLE IF NOT EXISTS subdistricts (
  code TEXT PRIMARY KEY,
  name_th TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT OR IGNORE INTO subdistricts (code, name_th, name_en, postal_code) VALUES
  ('540601', 'บ้านหนุน', 'Ban Nun', '54120'),
  ('540602', 'บ้านกลาง', 'Ban Klang', '54120'),
  ('540603', 'ห้วยหม้าย', 'Huai Mai', '54120'),
  ('540604', 'เตาปูน', 'Tao Pun', '54120'),
  ('540605', 'หัวเมือง', 'Hua Mueang', '54120'),
  ('540606', 'สะเอียบ', 'Sa-iap', '54120'),
  ('540607', 'แดนชุมพล', 'Daen Chumphon', '54120'),
  ('540608', 'ทุ่งน้าว', 'Thung Nao', '54120');

ALTER TABLE units ADD COLUMN legacy_5digit_code TEXT NOT NULL DEFAULT '';
ALTER TABLE units ADD COLUMN service_type TEXT NOT NULL DEFAULT '';
ALTER TABLE units ADD COLUMN subdistrict_code TEXT NOT NULL DEFAULT '';
ALTER TABLE units ADD COLUMN notes TEXT NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_units_active_hospcode9_unique
  ON units (hospcode9)
  WHERE active = 1 AND hospcode9 != '';

CREATE TABLE IF NOT EXISTS villages (
  code TEXT PRIMARY KEY,
  village_code_8digit TEXT NOT NULL DEFAULT '',
  subdistrict_code TEXT NOT NULL REFERENCES subdistricts (code),
  tambon TEXT NOT NULL,
  village_no INTEGER NOT NULL CHECK (village_no >= 1 AND village_no <= 99),
  name_th TEXT NOT NULL,
  unit_code TEXT NOT NULL DEFAULT '',
  is_primary_location INTEGER NOT NULL DEFAULT 0 CHECK (is_primary_location IN (0, 1)),
  households INTEGER NOT NULL DEFAULT 0 CHECK (households >= 0),
  notes TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (subdistrict_code, village_no)
);

CREATE INDEX IF NOT EXISTS idx_villages_unit_active
  ON villages (unit_code, active);

CREATE INDEX IF NOT EXISTS idx_villages_tambon_no
  ON villages (tambon, village_no);

ALTER TABLE ncds_records ADD COLUMN unit_code TEXT NOT NULL DEFAULT '';
ALTER TABLE carb_records ADD COLUMN unit_code TEXT NOT NULL DEFAULT '';
ALTER TABLE elderly_wait_records ADD COLUMN unit_code TEXT NOT NULL DEFAULT '';
ALTER TABLE elderly_ok_records ADD COLUMN unit_code TEXT NOT NULL DEFAULT '';
