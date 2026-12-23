import { env } from 'cloudflare:workers';
import {
  budgetYearsResponseSchema,
  carbResponseSchema,
  elderlyJsonResponseSchema,
  elderlyScreenedListResponseSchema,
  maskName,
  ncdsResponseSchema,
  NO_TAMBON_SENTINEL,
  tambonsResponseSchema,
} from '@shared/index';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ELDERLY_DIM_KEYS,
  ELDERLY_SCREENED_PAGE_SIZE,
  queryBudgetYears,
  queryElderlyOverview,
  queryElderlyScreenedPage,
  queryElderlyWaitPage,
  queryGenericDataset,
  queryTambons,
  resolveEffectiveTambonFilter,
} from './dashboard';

const SYNTH_HASH_2569 = '1'.repeat(64);
const SYNTH_HASH_2570 = '2'.repeat(64);

describe('resolveEffectiveTambonFilter', () => {
  it('returns null only for unrestricted SUPER_ADMIN with no UI filter', () => {
    expect(resolveEffectiveTambonFilter([], [])).toBeNull();
    expect(resolveEffectiveTambonFilter([], undefined)).toBeNull();
  });

  it('narrows SUPER_ADMIN results when UI tambons are requested', () => {
    expect(resolveEffectiveTambonFilter([], ['บ้านกลาง', 'บ้านหนุน', 'บ้านกลาง'])).toEqual([
      'บ้านกลาง',
      'บ้านหนุน',
    ]);
  });

  it('enforces scope and intersects UI tambons without ever widening scope', () => {
    expect(resolveEffectiveTambonFilter(['บ้านกลาง', 'บ้านหนุน'])).toEqual(['บ้านกลาง', 'บ้านหนุน']);
    expect(resolveEffectiveTambonFilter(['บ้านกลาง', 'บ้านหนุน'], ['บ้านหนุน', 'ห้วยหม้าย'])).toEqual([
      'บ้านหนุน',
    ]);
    expect(resolveEffectiveTambonFilter(['บ้านกลาง'], ['ห้วยหม้าย'])).toEqual([NO_TAMBON_SENTINEL]);
  });

  it('always fails closed when scope contains __NO_TAMBON__', () => {
    expect(resolveEffectiveTambonFilter([NO_TAMBON_SENTINEL])).toEqual([NO_TAMBON_SENTINEL]);
    expect(resolveEffectiveTambonFilter([NO_TAMBON_SENTINEL], ['บ้านกลาง'])).toEqual([
      NO_TAMBON_SENTINEL,
    ]);
  });
});

describe('Dashboard D1 repository (multi-year, scoping, SQL aggregation, PDPA)', () => {
  beforeAll(async () => {
    // Seed 100% synthetic multi-year fixtures covering 2569, 2570, superseded runs, and staged runs
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sync_meta'),
      env.DB.prepare('DELETE FROM ncds_records'),
      env.DB.prepare('DELETE FROM carb_records'),
      env.DB.prepare('DELETE FROM elderly_wait_records'),
      env.DB.prepare('DELETE FROM elderly_ok_records'),
      env.DB.prepare('DELETE FROM sync_runs'),

      // Sync runs for 2569 (active + superseded) and 2570 (active + staged uncommitted)
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('run-ncds-2569-old', '2569', 'NCDS', 'committed', ?, 1, 1)",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('run-ncds-2569-active', '2569', 'NCDS', 'committed', ?, 3, 3)",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('run-carb-2569-active', '2569', 'CARB', 'committed', ?, 2, 2)",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('run-wait-2569-active', '2569', 'ELDERLY_WAIT', 'committed', ?, 2, 2)",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('run-ok-2569-active', '2569', 'ELDERLY_OK', 'committed', ?, 4, 4)",
      ).bind(SYNTH_HASH_2569),

      // 2570 has CARB + ELDERLY_OK active (no NCDS yet — exercises getTambons newest-synced fallback),
      // plus a staged-only NCDS run with active_run_id = NULL
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('run-ncds-2570-staged', '2570', 'NCDS', 'staged', ?, 1, 1)",
      ).bind(SYNTH_HASH_2570),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('run-carb-2570-active', '2570', 'CARB', 'committed', ?, 1, 1)",
      ).bind(SYNTH_HASH_2570),
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, content_hash, expected_rows, received_rows) VALUES ('run-ok-2570-active', '2570', 'ELDERLY_OK', 'committed', ?, 105, 105)",
      ).bind(SYNTH_HASH_2570),

      // sync_meta pointers
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2569', 'NCDS', 'run-ncds-2569-active', ?, 3, '30/09/2569 17:00', '✅ สำเร็จ — 3 แถว')",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2569', 'CARB', 'run-carb-2569-active', ?, 2, '30/09/2569 17:01', '✅ สำเร็จ — 2 แถว')",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2569', 'ELDERLY_WAIT', 'run-wait-2569-active', ?, 2, '30/09/2569 17:02', '✅ สำเร็จ — 2 แถว')",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2569', 'ELDERLY_OK', 'run-ok-2569-active', ?, 4, '30/09/2569 17:03', '✅ สำเร็จ — 4 แถว')",
      ).bind(SYNTH_HASH_2569),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2570', 'NCDS', NULL, '', 0, '-', 'staged')",
      ),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2570', 'CARB', 'run-carb-2570-active', ?, 1, '02/10/2570 08:00', '✅ สำเร็จ — 1 แถว')",
      ).bind(SYNTH_HASH_2570),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, content_hash, row_count, updated_at, last_status) VALUES ('2570', 'ELDERLY_OK', 'run-ok-2570-active', ?, 105, '02/10/2570 08:05', '✅ สำเร็จ — 105 แถว')",
      ).bind(SYNTH_HASH_2570),

      // Superseded 2569 NCDS row (must NEVER appear in queries)
      env.DB.prepare(
        "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ('2569', 'run-ncds-2569-old', 0, 'ตำบลเก่า', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'ข้อมูลเก่า ไม่ควรเห็น',
          ตำบล: 'ตำบลเก่า',
        }),
      ),

      // Staged uncommitted 2570 NCDS row (must NEVER appear in queries)
      env.DB.prepare(
        "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ('2570', 'run-ncds-2570-staged', 0, 'ตำบลค้าง', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'ข้อมูลค้าง ไม่ควรเห็น',
          ตำบล: 'ตำบลค้าง',
        }),
      ),

      // Active 2569 NCDS rows (3 rows across 2 tambons + non-whitelisted ชื่อเล่น column)
      env.DB.prepare(
        "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ('2569', 'run-ncds-2569-active', 0, 'บ้านกลาง', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'สมหญิง ทดสอบหนึ่ง',
          ชื่อเล่น: 'หญิง',
          ผู้คัดกรอง: 'เจ้าหน้าที่ หนึ่ง',
          'อสม.รับผิดชอบ': 'อสม หนึ่ง',
          ตำบล: 'บ้านกลาง',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ('2569', 'run-ncds-2569-active', 1, 'บ้านหนุน', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'สมชาย ทดสอบสอง',
          ชื่อ: 'สมชาย',
          ตำบล: 'บ้านหนุน',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ('2569', 'run-ncds-2569-active', 2, 'ห้วยหม้าย', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นางสาว',
          'ชื่อ-นามสกุล': 'มานี ทดสอบสาม',
          ตำบล: 'ห้วยหม้าย',
        }),
      ),

      // Active 2569 & 2570 CARB rows
      env.DB.prepare(
        "INSERT INTO carb_records (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ('2569', 'run-carb-2569-active', 0, 'บ้านกลาง', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'คาร์บ สองหกเก้า',
          ตำบล: 'บ้านกลาง',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO carb_records (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ('2569', 'run-carb-2569-active', 1, 'บ้านหนุน', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'คาร์บ บ้านหนุน',
          ตำบล: 'บ้านหนุน',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO carb_records (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ('2570', 'run-carb-2570-active', 0, 'บ้านกลาง', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'คาร์บ สองเจ็ดศูนย์',
          ตำบล: 'บ้านกลาง',
        }),
      ),

      // Active 2569 ELDERLY_WAIT rows
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ('2569', 'run-wait-2569-active', 0, 'บ้านกลาง', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'รอคัดกรอง หนึ่ง',
          'อสม.รับผิดชอบ': 'อาสา บ้านกลาง',
          ตำบล: 'บ้านกลาง',
        }),
      ),
      env.DB.prepare(
        "INSERT INTO elderly_wait_records (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ('2569', 'run-wait-2569-active', 1, 'บ้านหนุน', ?)",
      ).bind(
        JSON.stringify({
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'รอคัดกรอง สอง',
          'อสม.รับผิดชอบ': 'อาสา บ้านหนุน',
          ตำบล: 'บ้านหนุน',
        }),
      ),

      // Active 2569 ELDERLY_OK rows (4 rows across 3 tambons exercising all 9 dimensions + empty dim cell)
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2569', 'run-ok-2569-active', 0, 'บ้านกลาง', 'นาง', 'ผู้สูงอายุ หนึ่ง', '2495', 'ปกติ', 'ผู้คัดกรอง กข', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2569', 'run-ok-2569-active', 1, 'บ้านกลาง', 'นาย', 'ผู้สูงอายุ สอง', '2490', 'เสี่ยง', 'ผู้คัดกรอง คง', 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2569', 'run-ok-2569-active', 2, 'บ้านหนุน', 'นางสาว', 'ผู้สูงอายุ สาม', '2492', 'เสี่ยง', 'ผู้คัดกรอง จฉ', 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง', 'ปกติ', 'เสี่ยง', '')",
      ),
      env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2569', 'run-ok-2569-active', 3, 'ห้วยหม้าย', 'นาย', 'ผู้สูงอายุ สี่', '2488', 'ปกติ', 'ผู้คัดกรอง ชซ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'เสี่ยง')",
      ),
    ]);

    // Seed 105 rows for 2570 ELDERLY_OK to test 50-row pagination edge cases (3 pages: 50, 50, 5)
    const ok2570Stmts = Array.from({ length: 105 }, (_, i) => {
      const tambon = i < 70 ? 'บ้านกลาง' : 'บ้านหนุน';
      const summary = i % 3 === 0 ? 'เสี่ยง' : 'ปกติ';
      return env.DB.prepare(
        "INSERT INTO elderly_ok_records (budget_year, sync_run_id, row_index, tambon, prefix, full_name, birth_year_be, summary_result, screener, dim1, dim2, dim3, dim4, dim5, dim6, dim7, dim8, dim9) VALUES ('2570', 'run-ok-2570-active', ?, ?, 'นาง', ?, '2493', ?, ?, 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ', 'ปกติ')",
      ).bind(i, tambon, `ทดสอบแถว ลำดับ${i + 1}`, summary, `ผู้คัดกรอง ลำดับ${i + 1}`);
    });
    await env.DB.batch(ok2570Stmts);
  });

  it('queryBudgetYears scans sync_meta active_run_id IS NOT NULL and computes smart defaultBudgetYear', async () => {
    // On 2026-10-15 ICT -> currentBudgetYear is 2570 (synced in 2570 & 2569)
    const oct2026Ms = Date.parse('2026-10-15T00:00:00+07:00');
    const info2570 = budgetYearsResponseSchema.parse(await queryBudgetYears(env.DB, oct2026Ms));
    expect(info2570).toEqual({
      currentBudgetYear: '2570',
      defaultBudgetYear: '2570',
      availableYears: ['2570', '2569'],
      syncedYears: ['2570', '2569'],
    });

    // On 2027-10-15 ICT -> currentBudgetYear is 2571 (not yet synced), falls back defaultBudgetYear to newest synced (2570)
    const oct2027Ms = Date.parse('2027-10-15T00:00:00+07:00');
    const info2571 = budgetYearsResponseSchema.parse(await queryBudgetYears(env.DB, oct2027Ms));
    expect(info2571).toEqual({
      currentBudgetYear: '2571',
      defaultBudgetYear: '2570',
      availableYears: ['2571', '2570', '2569'],
      syncedYears: ['2570', '2569'],
    });
  });

  it('queryTambons enforces scope, excludes superseded/staged runs, and falls back to newest synced NCDS year', async () => {
    // 2569 active NCDS for SUPER_ADMIN: exact 3 tambons, excluding superseded 'ตำบลเก่า'
    const admin2569 = tambonsResponseSchema.parse(await queryTambons(env.DB, '2569', []));
    expect(admin2569).toEqual({
      budgetYear: '2569',
      tambons: ['บ้านกลาง', 'บ้านหนุน', 'ห้วยหม้าย'],
    });

    // 2570 has only staged NCDS (active_run_id IS NULL) -> falls back to 2569 NCDS, still scoped!
    const scoped2570 = tambonsResponseSchema.parse(
      await queryTambons(env.DB, '2570', ['บ้านกลาง', 'บ้านหนุน']),
    );
    expect(scoped2570).toEqual({
      budgetYear: '2570',
      tambons: ['บ้านกลาง', 'บ้านหนุน'],
    });

    // Fail-closed __NO_TAMBON__ returns zero tambons
    const noTambon = tambonsResponseSchema.parse(
      await queryTambons(env.DB, '2569', [NO_TAMBON_SENTINEL]),
    );
    expect(noTambon).toEqual({
      budgetYear: '2569',
      tambons: [],
    });
  });

  it('queryGenericDataset enforces multi-year isolation, active_run_id, tambon scoping, and exact PDPA whitelist masking', async () => {
    // SUPER_ADMIN sees all 3 active 2569 NCDS rows UNMASKED (excluding superseded & staged runs)
    const adminNcds = ncdsResponseSchema.parse(
      await queryGenericDataset(env.DB, 'NCDS', '2569', [], { maskNames: false }),
    );
    expect(adminNcds.budgetYear).toBe('2569');
    expect(adminNcds.total).toBe(3);
    expect(adminNcds.updatedAt).toBe('30/09/2569 17:00');
    expect(adminNcds.records[0]?.['ชื่อ-นามสกุล']).toBe('สมหญิง ทดสอบหนึ่ง');
    expect(adminNcds.records[0]?.['ผู้คัดกรอง']).toBe('เจ้าหน้าที่ หนึ่ง');
    expect(adminNcds.records[0]?.['อสม.รับผิดชอบ']).toBe('อสม หนึ่ง');

    // UNIT_ADMIN / STAFF scoped to บ้านกลาง gets masked whitelisted columns, unmasked คำนำหน้า & ชื่อเล่น
    const staffNcds = ncdsResponseSchema.parse(
      await queryGenericDataset(env.DB, 'NCDS', '2569', ['บ้านกลาง'], { maskNames: true }),
    );
    expect(staffNcds.total).toBe(1);
    expect(staffNcds.records[0]?.['คำนำหน้า']).toBe('นาง');
    expect(staffNcds.records[0]?.['ชื่อเล่น']).toBe('หญิง');
    expect(staffNcds.records[0]?.['ชื่อ-นามสกุล']).toBe(maskName('สมหญิง ทดสอบหนึ่ง'));
    expect(staffNcds.records[0]?.['ผู้คัดกรอง']).toBe(maskName('เจ้าหน้าที่ หนึ่ง'));
    expect(staffNcds.records[0]?.['อสม.รับผิดชอบ']).toBe(maskName('อสม หนึ่ง'));

    // Fail-closed __NO_TAMBON__ returns 0 rows
    const deniedNcds = ncdsResponseSchema.parse(
      await queryGenericDataset(env.DB, 'NCDS', '2569', [NO_TAMBON_SENTINEL], { maskNames: true }),
    );
    expect(deniedNcds.total).toBe(0);
    expect(deniedNcds.records).toEqual([]);

    // Multi-year isolation on CARB: 2569 has 2 rows, 2570 has 1 distinct row
    const carb2569 = carbResponseSchema.parse(
      await queryGenericDataset(env.DB, 'CARB', '2569', [], { maskNames: false }),
    );
    const carb2570 = carbResponseSchema.parse(
      await queryGenericDataset(env.DB, 'CARB', '2570', [], { maskNames: false }),
    );
    expect(carb2569.total).toBe(2);
    expect(carb2570.total).toBe(1);
    expect(carb2570.records[0]?.['ชื่อ-นามสกุล']).toBe('คาร์บ สองเจ็ดศูนย์');

    // Unsynced year (2570 NCDS active_run_id IS NULL) returns empty dataset cleanly
    const unsyncedNcds = ncdsResponseSchema.parse(
      await queryGenericDataset(env.DB, 'NCDS', '2570', [], { maskNames: false }),
    );
    expect(unsyncedNcds.total).toBe(0);
    expect(unsyncedNcds.records).toEqual([]);
  });

  it('queryElderlyOverview computes SQL 9-dim aggregation, per-tambon GROUP BY, allTambons before UI filter, and masks wait records', async () => {
    // 1. SUPER_ADMIN unfiltered 2569 -> all 4 screened rows, exact 9-dimension counts
    const adminOverview = elderlyJsonResponseSchema.parse(
      await queryElderlyOverview(env.DB, '2569', [], { maskNames: false }),
    );
    expect(adminOverview.budgetYear).toBe('2569');
    expect(adminOverview.allTambons).toEqual(['บ้านกลาง', 'บ้านหนุน', 'ห้วยหม้าย']);
    expect(adminOverview.screened.total).toBe(4);
    expect(adminOverview.screened.updatedAt).toBe('30/09/2569 17:03');
    expect(adminOverview.screened.summary).toEqual({
      normal: 2,
      risk: 2,
      tambons: [
        { name: 'บ้านกลาง', normal: 1, risk: 1 },
        { name: 'บ้านหนุน', normal: 0, risk: 1 },
        { name: 'ห้วยหม้าย', normal: 1, risk: 0 },
      ],
      units: [
        {
          unitCode: '',
          unitName: 'ยังไม่ระบุหน่วยบริการ',
          tambon: '',
          screened: 4,
          normal: 2,
          risk: 2,
          wait: 2,
          coveragePercent: 66.7,
          riskPercent: 50,
          isUnmapped: true,
        },
      ],
      dimCounts: {
        [ELDERLY_DIM_KEYS[0]]: { total: 4, risk: 1 },
        [ELDERLY_DIM_KEYS[1]]: { total: 4, risk: 1 },
        [ELDERLY_DIM_KEYS[2]]: { total: 4, risk: 1 },
        [ELDERLY_DIM_KEYS[3]]: { total: 4, risk: 1 },
        [ELDERLY_DIM_KEYS[4]]: { total: 4, risk: 1 },
        [ELDERLY_DIM_KEYS[5]]: { total: 4, risk: 1 },
        [ELDERLY_DIM_KEYS[6]]: { total: 4, risk: 1 },
        [ELDERLY_DIM_KEYS[7]]: { total: 4, risk: 1 },
        // Row 2 has dim9 = '' so total is 3 (only ปกติ/เสี่ยง counted), risk is 2 (rows 1 and 3)
        [ELDERLY_DIM_KEYS[8]]: { total: 3, risk: 2 },
      },
    });
    expect('records' in adminOverview.wait && adminOverview.wait.total).toBe(2);

    // 2. Multi-tambon UI filter narrows BOTH wait & screened, while allTambons stays scope-only!
    const filtered = elderlyJsonResponseSchema.parse(
      await queryElderlyOverview(env.DB, '2569', ['บ้านกลาง', 'บ้านหนุน'], {
        maskNames: true,
        tambonFilter: ['บ้านกลาง'],
      }),
    );
    expect(filtered.allTambons).toEqual(['บ้านกลาง', 'บ้านหนุน']);
    expect(filtered.screened.total).toBe(2);
    expect(filtered.screened.summary?.normal).toBe(1);
    expect(filtered.screened.summary?.risk).toBe(1);
    expect(filtered.screened.summary?.tambons).toEqual([{ name: 'บ้านกลาง', normal: 1, risk: 1 }]);
    expect(filtered.screened.summary?.dimCounts['ด้านที่ 9']).toEqual({ total: 2, risk: 1 });
    if ('records' in filtered.wait) {
      expect(filtered.wait.total).toBe(1);
      expect(filtered.wait.records).toEqual([]);
    } else {
      expect.unreachable('Expected wait summary object');
    }

    // 2b. Lazy queryElderlyWaitPage returns the masked & PII-stripped wait record
    const waitPage = await queryElderlyWaitPage(env.DB, '2569', ['บ้านกลาง', 'บ้านหนุน'], {
      page: 1,
      maskNames: true,
      tambonFilter: ['บ้านกลาง'],
    });
    expect(waitPage.total).toBe(1);
    expect(waitPage.records[0]?.['ชื่อ-นามสกุล']).toBe(maskName('รอคัดกรอง หนึ่ง'));
    expect(waitPage.records[0]?.['อสม.รับผิดชอบ']).toBe(maskName('อาสา บ้านกลาง'));
    expect(waitPage.records[0]).not.toHaveProperty('เลขบัตรประชาชน');

    // 3. Fail-closed __NO_TAMBON__ returns 0 wait, 0 screened, empty allTambons
    const denied = elderlyJsonResponseSchema.parse(
      await queryElderlyOverview(env.DB, '2569', [NO_TAMBON_SENTINEL], { maskNames: true }),
    );
    expect(denied.allTambons).toEqual([]);
    expect(denied.screened.total).toBe(0);
    expect(denied.screened.summary?.normal).toBe(0);
    expect(denied.screened.summary?.risk).toBe(0);
    expect(denied.screened.summary?.tambons).toEqual([]);
    if ('records' in denied.wait) {
      expect(denied.wait.total).toBe(0);
      expect(denied.wait.records).toEqual([]);
    }
  });

  it('queryElderlyScreenedPage paginates 50 rows/page in pure SQL with clamping, filters, and PDPA masking', async () => {
    expect(ELDERLY_SCREENED_PAGE_SIZE).toBe(50);

    // 2570 has 105 rows -> 3 pages (50, 50, 5)
    const p1 = elderlyScreenedListResponseSchema.parse(
      await queryElderlyScreenedPage(env.DB, '2570', [], { page: 1, maskNames: false }),
    );
    expect(p1.total).toBe(105);
    expect(p1.page).toBe(1);
    expect(p1.pages).toBe(3);
    expect(p1.records).toHaveLength(50);
    expect(p1.records[0]?.name).toBe('ทดสอบแถว ลำดับ1');

    const p3 = elderlyScreenedListResponseSchema.parse(
      await queryElderlyScreenedPage(env.DB, '2570', [], { page: 3, maskNames: false }),
    );
    expect(p3.page).toBe(3);
    expect(p3.records).toHaveLength(5);
    expect(p3.records[0]?.name).toBe('ทดสอบแถว ลำดับ101');
    expect(p3.records[4]?.name).toBe('ทดสอบแถว ลำดับ105');

    // Page beyond total pages clamps cleanly to last page (3)
    const clamped = elderlyScreenedListResponseSchema.parse(
      await queryElderlyScreenedPage(env.DB, '2570', [], { page: 99, maskNames: false }),
    );
    expect(clamped.page).toBe(3);
    expect(clamped.records).toHaveLength(5);

    // Non-SUPER_ADMIN receives masked name & screener, unmasked prefix/birth/tambon, scoped to บ้านหนุน (35 rows)
    const scopedMasked = elderlyScreenedListResponseSchema.parse(
      await queryElderlyScreenedPage(env.DB, '2570', ['บ้านหนุน'], {
        page: 1,
        resultFilter: 'เสี่ยง',
        maskNames: true,
      }),
    );
    // Rows 70..104 where i % 3 === 0 -> 72,75,78,81,84,87,90,93,96,99,102 = 11 rows
    expect(scopedMasked.total).toBe(11);
    expect(scopedMasked.pages).toBe(1);
    expect(scopedMasked.records).toHaveLength(11);
    expect(scopedMasked.records[0]).toEqual({
      prefix: 'นาง',
      name: maskName('ทดสอบแถว ลำดับ73'),
      birth: '2493',
      tambon: 'บ้านหนุน',
      screener: maskName('ผู้คัดกรอง ลำดับ73'),
      unitCode: '',
      unitName: 'ยังไม่ระบุหน่วยบริการ',
    });

    // Zero matching rows (fail-closed or empty filter) returns page: 1, pages: 0, records: []
    const empty = elderlyScreenedListResponseSchema.parse(
      await queryElderlyScreenedPage(env.DB, '2570', [NO_TAMBON_SENTINEL], {
        page: 1,
        maskNames: true,
      }),
    );
    expect(empty).toEqual({
      budgetYear: '2570',
      records: [],
      total: 0,
      page: 1,
      pages: 0,
    });
  });

  it('handles partial syncs, unsynced years, and defense-in-depth stripping of เลขบัตรประชาชน', async () => {
    // 2570 has ELDERLY_OK synced but ELDERLY_WAIT unsynced -> wait empty, screened populated
    const partial2570 = elderlyJsonResponseSchema.parse(
      await queryElderlyOverview(env.DB, '2570', [], { maskNames: false }),
    );
    expect(partial2570.screened.total).toBe(105);
    expect(partial2570.allTambons).toEqual(['บ้านกลาง', 'บ้านหนุน']);
    if ('records' in partial2570.wait) {
      expect(partial2570.wait.total).toBe(0);
      expect(partial2570.wait.records).toEqual([]);
    } else {
      expect.unreachable('Expected wait records object');
    }

    // Completely unsynced year (2568) -> summary: null, allTambons: [], screened page empty
    const unsyncedOverview = elderlyJsonResponseSchema.parse(
      await queryElderlyOverview(env.DB, '2568', [], { maskNames: false }),
    );
    expect(unsyncedOverview.screened.summary).toBeNull();
    expect(unsyncedOverview.screened.total).toBe(0);
    expect(unsyncedOverview.allTambons).toEqual([]);

    const unsyncedPage = elderlyScreenedListResponseSchema.parse(
      await queryElderlyScreenedPage(env.DB, '2568', [], { page: 1, maskNames: false }),
    );
    expect(unsyncedPage).toEqual({
      budgetYear: '2568',
      records: [],
      total: 0,
      page: 1,
      pages: 0,
    });

    // Defense-in-depth: even if a legacy NCDS row somehow contained เลขบัตรประชาชน, read strips it
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO sync_runs (run_id, budget_year, module_key, status, expected_rows, received_rows) VALUES ('run-ncds-2567-pid', '2567', 'NCDS', 'committed', 1, 1)",
      ),
      env.DB.prepare(
        "INSERT INTO sync_meta (budget_year, module_key, active_run_id, row_count, updated_at, last_status) VALUES ('2567', 'NCDS', 'run-ncds-2567-pid', 1, '01/01/2567 00:00', '✅')",
      ),
      env.DB.prepare(
        "INSERT INTO ncds_records (budget_year, sync_run_id, row_index, tambon, record_json) VALUES ('2567', 'run-ncds-2567-pid', 0, 'บ้านกลาง', ?)",
      ).bind(
        JSON.stringify({
          เลขบัตรประชาชน: 'synthetic-must-strip',
          'ชื่อ-นามสกุล': 'ทดสอบ ปิดบัง',
          ตำบล: 'บ้านกลาง',
        }),
      ),
    ]);

    const strippedNcds = ncdsResponseSchema.parse(
      await queryGenericDataset(env.DB, 'NCDS', '2567', [], { maskNames: true }),
    );
    expect(strippedNcds.total).toBe(1);
    expect(strippedNcds.records[0]).not.toHaveProperty('เลขบัตรประชาชน');
    expect(strippedNcds.records[0]?.['ชื่อ-นามสกุล']).toBe(maskName('ทดสอบ ปิดบัง'));
  });
});
