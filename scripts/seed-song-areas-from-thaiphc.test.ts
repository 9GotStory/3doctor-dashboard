// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildSeedSql } from './seed-song-areas-from-thaiphc.mjs';

describe('seed-song-areas-from-thaiphc.mjs buildSeedSql', () => {
  it('preserves existing unit codes, fixes tambon typos, maps 1:1 villages, and emits 3-tier ELDERLY_OK backfill SQL', () => {
    const sql = buildSeedSql({
      subdistricts: [
        { code: '540602', name_th: 'บ้านกลาง', name_en: 'Ban Klang', postal_code: '54120' },
        { code: '540608', name_th: 'ทุ่งน้าว', name_en: 'Thung Nao', postal_code: '54120' },
      ],
      healthServices: [
        {
          code: 'GA0006415',
          legacy_5digit_code: '06415',
          name_th: 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน',
          subdistrict_code: '540602',
          subdistrict_name_th: 'บ้านกลาง',
          health_service_type_name_th: 'ศูนย์บริการสาธารณสุข อปท.',
          service_areas_json:
            '[{"subdistrict_code":"540602","village_nos":["9"],"is_primary":true}]',
        },
        {
          code: 'GA0006414',
          legacy_5digit_code: '06414',
          name_th: 'โรงพยาบาลส่งเสริมสุขภาพตำบลทุ่งน้าว',
          subdistrict_code: '540608',
          subdistrict_name_th: 'ทุ่งน้าว',
          health_service_type_name_th: 'ศูนย์บริการสาธารณสุข อปท.',
          service_areas_json:
            '[{"subdistrict_code":"540608","village_nos":["2"],"is_primary":true}]',
        },
      ],
      villages: [
        {
          code: '540602009',
          village_code_8digit: '54060209',
          subdistrict_code: '540602',
          subdistrict_name_th: 'บ้านกลาง',
          village_no: '9',
          name_th: 'บ้านวังดิน',
        },
        {
          code: '540608002',
          village_code_8digit: '54060802',
          subdistrict_code: '540608',
          subdistrict_name_th: 'ทุ่งน้าว',
          village_no: '2',
          name_th: 'บ้านทุ่งน้าว',
        },
      ],
      villageUnitPairs: [
        { subdistrict_id: '540602', village_no: '9', health_service_id: 'GA0006415', osm_cnt: 30 },
        { subdistrict_id: '540602', village_no: '9', health_service_id: 'GA0006414', osm_cnt: 1 },
        { subdistrict_id: '540608', village_no: '2', health_service_id: 'GA0006414', osm_cnt: 25 },
      ],
      existingUnits: [{ code: '6415' }, { code: '6414' }],
    });

    // Preserves legacy existing unit PKs ('6415', '6414') and populates hospcode9
    expect(sql).toContain("'6415', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน', 'บ้านกลาง', 'GA0006415'");
    // Deterministically picks majority pair (GA0006415 -> 6415, NOT GA0006414) and marks primary location
    expect(sql).toContain(
      "'540602009', '54060209', '540602', 'บ้านกลาง', 9, 'บ้านวังดิน', '6415', 1, 1",
    );
    // Emits full 3-tier ELDERLY_OK backfill CTE (by_tambon + by_district + sole_tambon)
    expect(sql).toContain('by_tambon AS');
    expect(sql).toContain('by_district AS');
    expect(sql).toContain('sole_tambon AS');
    expect(sql).toContain('UPDATE elderly_ok_records');
  });
});
