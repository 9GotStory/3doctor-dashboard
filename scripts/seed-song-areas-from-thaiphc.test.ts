// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { planAreaImport } from './seed-song-areas-from-thaiphc.mjs';

const OFFICE_TYPE = 'สำนักงานสาธารณสุขอำเภอ';

const healthService = (
  code: string,
  name: string,
  sd: string,
  tambon: string,
  type = 'รพ.สต.',
) => ({
  code: `GA000${code}`,
  legacy_5digit_code: `0${code}`,
  name_th: name,
  subdistrict_code: sd,
  subdistrict_name_th: tambon,
  health_service_type_name_th: type,
  service_areas_json: `[{"subdistrict_code":"${sd}","village_nos":["9"],"is_primary":true}]`,
});
const village = (sd: string, tambon: string, no: number) => ({
  code: `${sd}${String(no).padStart(3, '0')}`,
  village_code_8digit: `${sd}${String(no).padStart(2, '0')}`,
  subdistrict_code: sd,
  subdistrict_name_th: tambon,
  village_no: String(no),
  name_th: `บ้าน${tambon} ${no}`,
});
const pair = (sd: string, no: number, code: string, count: number) => ({
  subdistrict_id: sd,
  village_no: String(no),
  health_service_id: `GA000${code}`,
  osm_cnt: count,
});

const source = () => ({
  subdistricts: [
    { code: '540602', name_th: 'บ้านกลาง', name_en: 'Ban Klang', postal_code: '54120' },
    { code: '540608', name_th: 'ทุ่งน้าว', name_en: 'Thung Nao', postal_code: '54120' },
  ],
  healthServices: [
    healthService('6415', 'รพ.สต.บ้านวังดิน', '540602', 'บ้านกลาง'),
    healthService('6414', 'รพ.สต.ทุ่งน้าว', '540608', 'ทุ่งน้าว'),
    healthService('6400', 'สสอ.สอง', '540602', 'บ้านกลาง', OFFICE_TYPE),
  ],
  villages: [
    village('540602', 'บ้านกลาง', 9),
    village('540602', 'บ้านกลาง', 10),
    village('540608', 'ทุ่งน้าว', 2),
  ],
  villageUnitPairs: [
    // The unit with the most อสม. comes first
    pair('540602', 9, '6415', 30),
    pair('540602', 9, '6414', 1),
    pair('540602', 10, '6415', 12),
    pair('540608', 2, '6414', 25),
  ],
});

/** The real schema, so that the generated SQL is run and not only read. */
function openTarget() {
  const db = new DatabaseSync(':memory:');
  const dir = join(import.meta.dirname, '..', 'migrations');
  for (const file of readdirSync(dir).sort()) db.exec(readFileSync(join(dir, file), 'utf8'));
  db.exec(`
    DELETE FROM villages; DELETE FROM units; DELETE FROM users;
    INSERT INTO units (code, name, tambon) VALUES ('6415', 'ชื่อเดิม', 'บ้านกลาง');
  `);
  const read = (sql: string) =>
    db
      .prepare(sql)
      .all()
      .map((row) => ({ ...row }));
  const runImport = (from = source()) => {
    const { sql, changes } = planAreaImport({
      ...from,
      existingUnits: read('SELECT code, name, tambon, hospcode9, service_type, active FROM units'),
      existingVillages: read('SELECT code, tambon, village_no, unit_code, active FROM villages'),
    });
    db.exec(sql);
    return changes;
  };
  return { db, read, runImport };
}

function addAccountsAndRows(db: DatabaseSync) {
  db.exec(`
    INSERT INTO users (email, role, unit_code, tambon) VALUES
      ('unit@example.test', 'UNIT_ADMIN', '6415', 'บ้านกลาง'),
      ('two@example.test', 'STAFF', '6414, 6415', 'ทุ่งน้าว,บ้านกลาง'),
      ('district@example.test', 'ADMIN', '', '');
    INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES
      ('wait', '2570', 'ELDERLY_WAIT', 'committed', 'h', 2, 2),
      ('ncds', '2570', 'NCDS', 'committed', 'h', 1, 1);
    INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count) VALUES
      ('2570', 'ELDERLY_WAIT', 'wait', 'h', 2), ('2570', 'NCDS', 'ncds', 'h', 1);
    INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES
      ('2570', 'wait', 0, 'บ้านกลาง', '6415', '{"หมู่ที่":"''09"}'),
      ('2570', 'wait', 1, 'บ้านกลาง', '6415', '{"หมู่ที่":"10"}');
    INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, unit_code, record_json) VALUES
      ('2570', 'ncds', 0, 'บ้านกลาง', '6414', '{"สังกัดหน่วยบริการ":"สสอ.สอง"}');
  `);
}

const UNIT_OF_VILLAGES = 'SELECT village_no, unit_code FROM villages ORDER BY code';
const UNIT_OF_WAITING = 'SELECT unit_code FROM elderly_wait_records ORDER BY row_index';
const TAMBON_OF_USERS = 'SELECT email, tambon FROM users ORDER BY email';

describe('planAreaImport', () => {
  it('fills an empty target and keeps the unit codes that are already in use', () => {
    const { read, runImport } = openTarget();
    const changes = runImport();

    expect(changes).toContain('unit 6415 รพ.สต.บ้านวังดิน: name "ชื่อเดิม" -> "รพ.สต.บ้านวังดิน"');
    expect(changes).toContain('unit 6414 รพ.สต.ทุ่งน้าว: new');
    expect(changes).toContain('village บ้านกลาง หมู่ 9 (540602009): new');
    expect(read('SELECT code, hospcode9 FROM units ORDER BY code')).toEqual([
      { code: '6400', hospcode9: 'GA0006400' },
      { code: '6414', hospcode9: 'GA0006414' },
      { code: '6415', hospcode9: 'GA0006415' },
    ]);
    expect(read('SELECT unit_code, is_primary_location FROM villages ORDER BY code')).toEqual([
      { unit_code: '6415', is_primary_location: 1 },
      { unit_code: '6415', is_primary_location: 0 },
      { unit_code: '6414', is_primary_location: 0 },
    ]);
  });

  it('changes nothing when thaiphc says the same', () => {
    const { db, read, runImport } = openTarget();
    runImport();
    addAccountsAndRows(db);
    const tables = [
      UNIT_OF_VILLAGES,
      UNIT_OF_WAITING,
      TAMBON_OF_USERS,
      'SELECT code, name, active FROM units ORDER BY code',
      'SELECT unit_code FROM ncds_records',
    ];
    const before = tables.map(read);
    expect(runImport()).toEqual([]);
    expect(tables.map(read)).toEqual(before);
  });

  it('follows thaiphc over a stored unit of a village, with the accounts and the waiting list', () => {
    const { db, read, runImport } = openTarget();
    runImport();
    addAccountsAndRows(db);
    const next = source();
    next.villageUnitPairs = [
      pair('540602', 9, '6414', 30),
      pair('540602', 10, '6415', 12),
      pair('540608', 2, '6415', 25),
    ];

    expect(runImport(next)).toEqual([
      'village บ้านกลาง หมู่ 9 (540602009): unit_code "6415" -> "6414"',
      'village ทุ่งน้าว หมู่ 2 (540608002): unit_code "6414" -> "6415"',
    ]);
    expect(read(UNIT_OF_VILLAGES).map((v) => v['unit_code'])).toEqual(['6414', '6415', '6415']);
    expect(read(UNIT_OF_WAITING)).toEqual([{ unit_code: '6414' }, { unit_code: '6415' }]);
    expect(read(TAMBON_OF_USERS)).toEqual([
      { email: 'district@example.test', tambon: '' },
      { email: 'two@example.test', tambon: 'ทุ่งน้าว,บ้านกลาง' },
      { email: 'unit@example.test', tambon: 'ทุ่งน้าว,บ้านกลาง' },
    ]);
    // Rows that name the district office stay with the unit that the sync gave them (#79)
    expect(read('SELECT unit_code FROM ncds_records')).toEqual([{ unit_code: '6414' }]);
  });

  it('clears the unit of a village that thaiphc gives to nobody, and says so', () => {
    const { db, read, runImport } = openTarget();
    runImport();
    addAccountsAndRows(db);
    const next = source();
    next.villageUnitPairs = next.villageUnitPairs.filter((p) => p.village_no !== '10');
    expect(runImport(next)).toEqual(['village บ้านกลาง หมู่ 10 (540602010): unit_code "6415" -> ""']);
    expect(read(UNIT_OF_WAITING)).toEqual([{ unit_code: '6415' }, { unit_code: '' }]);
  });

  it('switches off a unit and a village that thaiphc no longer has, and on again when they return', () => {
    const { db, read, runImport } = openTarget();
    runImport();
    addAccountsAndRows(db);
    const next = source();
    next.healthServices = next.healthServices.filter((h) => h.legacy_5digit_code !== '06414');
    next.villages = next.villages.filter((v) => v.subdistrict_code !== '540608');

    expect(runImport(next)).toEqual([
      'unit 6414 รพ.สต.ทุ่งน้าว: no longer in thaiphc, switched off',
      'village ทุ่งน้าว หมู่ 2 (540608002): no longer in thaiphc, switched off',
    ]);
    expect(read("SELECT active FROM units WHERE code = '6414'")).toEqual([{ active: 0 }]);
    expect(read(TAMBON_OF_USERS)[1]).toEqual({ email: 'two@example.test', tambon: 'บ้านกลาง' });

    expect(runImport()).toEqual([
      'unit 6414 รพ.สต.ทุ่งน้าว: switched on',
      'village ทุ่งน้าว หมู่ 2 (540608002): switched on',
    ]);
    expect(read(TAMBON_OF_USERS)[1]?.['tambon']).toBe('ทุ่งน้าว,บ้านกลาง');
  });

  it('stops when thaiphc answers with nothing, instead of switching everything off', () => {
    const { runImport } = openTarget();
    expect(() => runImport({ ...source(), villageUnitPairs: [] })).toThrow(/villageUnitPairs/);
  });
});
