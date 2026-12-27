import { env } from 'cloudflare:workers';
import {
  apiErrorEnvelopeSchema,
  type DatasetModuleKey,
  MODULE_KEYS,
  syncStatusResponseSchema,
} from '@shared/index';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { WorkerBindings } from '../types';

const ORIGIN = 'https://source-column-changes.example.test';
const RUNNER_TOKEN = 'synthetic-runner-token-source-column-changes';
const NOW_MS = Date.parse('2026-12-29T08:00:00+07:00');
const YEAR = '2570';
const testEnv: WorkerBindings = { ...env, SYNC_RUNNER_TOKEN: RUNNER_TOKEN };

const VOLUNTEER = ['ลำดับ', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'อำเภอ', 'ตำบล', 'สังกัดหน่วยบริการ'];

/** The columns of the four source files, as the parser names them. */
const FILES: Record<DatasetModuleKey, string[]> = {
  NCDS: [
    ...VOLUNTEER,
    'สถานะการคัดกรองตนเอง',
    'สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป',
    'สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ',
    'สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)',
    'สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่',
    'สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน',
  ],
  CARB: [...VOLUNTEER, 'สถานะนับคาร์บตนเอง', 'สถานะนับคาร์บประชาชน'],
  ELDERLY_WAIT: [
    'ลำดับ',
    'เลขบัตรประชาชน',
    'คำนำหน้า',
    'ชื่อ-นามสกุล',
    'อายุ (ปี)',
    'บ้านเลขที่',
    'หมู่ที่',
    'ตำบล',
    'อำเภอ',
    'อสม.รับผิดชอบ',
  ],
  ELDERLY_OK: [
    'ลำดับ',
    'เลขบัตรประชาชน',
    'คำนำหน้า',
    'ชื่อ-นามสกุล',
    'วัน/เดือน/ปี(เกิด)',
    'บ้านเลขที่',
    'หมู่ที่',
    'ตำบล',
    'อำเภอ',
    'ผลการคัดกรอง_ด้านที่ 1',
    ...Array.from({ length: 8 }, (_, i) => `ด้านที่ ${i + 2}`),
    'สรุปผล',
    'ผู้คัดกรอง',
  ],
};

const without = (moduleKey: DatasetModuleKey, ...gone: string[]) =>
  FILES[moduleKey].filter((name) => !gone.includes(name));

const SCREENED_COLUMNS = {
  prefix: '',
  full_name: '',
  birth_year_be: '',
  summary_result: '',
  screener: '',
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`dim${i + 1}`, ''])),
};

describe('columns that come and go in a source file (#185, ADR-0027)', () => {
  const app = createApp({ now: () => NOW_MS });

  const request = (path: string, body?: unknown) =>
    app.request(
      `${ORIGIN}/api/sync/${path}`,
      {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${RUNNER_TOKEN}` },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
      testEnv,
    );

  const stage = (
    moduleKey: DatasetModuleKey,
    headers: string[] | undefined,
    extra: Record<string, unknown> = {},
  ) =>
    request('stage', {
      moduleKey,
      budgetYear: YEAR,
      contentHash: 'a'.repeat(64),
      expectedRows: 1,
      headers,
      ...extra,
    });

  const sync = async (
    moduleKey: DatasetModuleKey,
    headers: string[] | undefined,
    extra: Record<string, unknown> = {},
  ) => {
    const res = await stage(moduleKey, headers, extra);
    expect(res.status).toBe(201);
    const { runId } = (await res.json()) as { runId: string };
    const row = {
      rowIndex: 0,
      tambon: 'บ้านกลาง',
      ...(moduleKey === 'ELDERLY_OK' ? SCREENED_COLUMNS : {}),
      record: Object.fromEntries((headers ?? []).map((name) => [name, 'ก'])),
    };
    expect((await request('chunk', { runId, moduleKey, rows: [row] })).status).toBe(200);
    expect((await request('commit', { runId })).status).toBe(200);
    return runId;
  };

  const refusalOf = async (res: Response) => {
    expect(res.status).toBe(409);
    return apiErrorEnvelopeSchema.parse(await res.json()).error;
  };

  const statusOf = async (moduleKey: DatasetModuleKey, budgetYear = YEAR) =>
    syncStatusResponseSchema.parse(await (await request(`status?budgetYear=${budgetYear}`)).json())[
      moduleKey
    ];

  const auditOf = async (action: string) => {
    const { results } = await env.DB.prepare(
      'SELECT details FROM audit_log WHERE action = ? ORDER BY id',
    )
      .bind(action)
      .all<{ details: string }>();
    return results.map((row) => row.details);
  };

  const activeRun = async (moduleKey: DatasetModuleKey) =>
    (
      await env.DB.prepare(
        'SELECT active_run_id FROM sync_meta WHERE budget_year = ? AND module_key = ?',
      )
        .bind(YEAR, moduleKey)
        .first<{ active_run_id: string }>()
    )?.active_run_id;

  beforeEach(async () => {
    await env.DB.batch(
      [
        'audit_log',
        'sync_meta',
        'ncds_records',
        'carb_records',
        'elderly_wait_records',
        'elderly_ok_records',
        'sync_runs',
      ].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
    );
  });

  describe('a file that lost a column that figures are computed from', () => {
    it('is refused, and the data in use stays in use', async () => {
      const runId = await sync('NCDS', FILES.NCDS);

      const error = await refusalOf(
        await stage('NCDS', without('NCDS', 'ตำบล', 'สถานะการคัดกรองตนเอง', 'อำเภอ')),
      );

      expect(error.code).toBe('COLUMNS_MISSING');
      expect(error.message).toMatch(/“ตำบล” และ “สถานะการคัดกรองตนเอง”$/);
      expect(await activeRun('NCDS')).toBe(runId);
      const staged = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM sync_runs WHERE status = 'staged'",
      ).first<{ n: number }>();
      expect(staged?.n).toBe(0);
      const status = await statusOf('NCDS');
      expect(status?.rowCount).toBe(1);
      expect(status?.lastRun).toBe('29/12/2569 08:00:00');
      expect(status?.lastStatus).toBe(
        '⚠️ ไม่บันทึกไฟล์ใหม่ เพราะไม่มีคอลัมน์ที่ใช้คำนวณตัวเลข ได้แก่ “ตำบล” และ “สถานะการคัดกรองตนเอง” โปรดตรวจรายงานนี้ในระบบ 3 หมอ หากต้นทางเปลี่ยนจริง ให้รับไฟล์ตามคู่มือผู้ดูแลระบบ (ใช้ข้อมูลเก่า ณ 29/12/2569 08:00)',
      );
      expect(await auditOf('SYNC_REFUSED')).toEqual([
        'NCDS [2570] missing=“ตำบล” และ “สถานะการคัดกรองตนเอง” source=runner colo=local',
      ]);
    });

    /** Columns that no figure is computed from. */
    const FREE = ['ลำดับ', 'เลขบัตรประชาชน', 'อำเภอ', 'บ้านเลขที่'];

    it.each(MODULE_KEYS)('is refused for each such column of %s, and for no other', async (key) => {
      await sync(key, FILES[key]);
      for (const name of FILES[key]) {
        const res = await stage(key, without(key, name));
        expect([name, res.status]).toEqual([name, FREE.includes(name) ? 201 : 409]);
      }
    });

    it('is not suspected when only the merged header above a dimension moved', async () => {
      await sync('ELDERLY_OK', FILES.ELDERLY_OK);
      const headers = FILES.ELDERLY_OK.map((name) => name.replace('ผลการคัดกรอง_', ''));
      expect((await stage('ELDERLY_OK', headers)).status).toBe(201);
    });

    it('is compared only with the same fiscal year and dataset', async () => {
      await sync('NCDS', FILES.NCDS, { budgetYear: '2569' });
      await sync('CARB', FILES.CARB);
      expect((await stage('NCDS', without('NCDS', 'ตำบล'))).status).toBe(201);
    });

    it('is refused when nobody knows the columns of the data in use', async () => {
      await sync('NCDS', undefined);
      const error = await refusalOf(await stage('NCDS', without('NCDS', 'ตำบล')));
      expect(error.code).toBe('COLUMNS_MISSING');
      expect((await stage('NCDS', FILES.NCDS)).status).toBe(201);
    });

    it('is accepted once an operator has checked the source, and is the file to compare with', async () => {
      await sync('NCDS', FILES.NCDS);
      const shorter = without('NCDS', 'ตำบล');
      expect((await stage('NCDS', shorter, { acceptFewerRows: true })).status).toBe(409);
      const runId = await sync('NCDS', shorter, { acceptMissingColumns: true });
      expect(await activeRun('NCDS')).toBe(runId);
      expect((await stage('NCDS', shorter)).status).toBe(201);
    });
  });

  describe('any other column that comes or goes', () => {
    const CHANGED = [...without('ELDERLY_WAIT', 'อำเภอ', 'บ้านเลขที่'), 'โทรศัพท์'];
    const CHANGES = { added: ['โทรศัพท์'], removed: ['บ้านเลขที่', 'อำเภอ'] };

    it('is reported on the status and once in the audit log, until a run without a difference', async () => {
      await sync('ELDERLY_WAIT', FILES.ELDERLY_WAIT);
      await sync('ELDERLY_WAIT', CHANGED);

      expect((await statusOf('ELDERLY_WAIT'))?.columnChanges).toEqual(CHANGES);
      const entry =
        'ELDERLY_WAIT [2570] added=“โทรศัพท์” removed=“บ้านเลขที่” และ “อำเภอ” source=runner colo=local';
      expect(await auditOf('SYNC_COLUMNS_CHANGED')).toEqual([entry]);

      // The same file the next day is no new run
      const touch = { moduleKey: 'ELDERLY_WAIT', budgetYear: YEAR, contentHash: 'a'.repeat(64) };
      expect((await request('touch', touch)).status).toBe(200);
      expect((await statusOf('ELDERLY_WAIT'))?.columnChanges).toEqual(CHANGES);

      await sync('ELDERLY_WAIT', CHANGED);
      expect((await statusOf('ELDERLY_WAIT'))?.columnChanges).toBeUndefined();
      expect(await auditOf('SYNC_COLUMNS_CHANGED')).toEqual([entry]);
    });

    it('is not reported before the run is in use', async () => {
      await sync('ELDERLY_WAIT', FILES.ELDERLY_WAIT);
      expect((await stage('ELDERLY_WAIT', CHANGED)).status).toBe(201);
      expect((await statusOf('ELDERLY_WAIT'))?.columnChanges).toBeUndefined();
      expect(await auditOf('SYNC_COLUMNS_CHANGED')).toEqual([]);
    });

    it('is nothing to report in another order, in a first run, or without known columns', async () => {
      await sync('ELDERLY_WAIT', undefined);
      await sync('ELDERLY_WAIT', FILES.ELDERLY_WAIT);
      await sync('ELDERLY_WAIT', FILES.ELDERLY_WAIT.toReversed());
      await sync('ELDERLY_OK', FILES.ELDERLY_OK, { budgetYear: '2569' });
      await sync('ELDERLY_OK', without('ELDERLY_OK', 'อำเภอ'));

      expect((await statusOf('ELDERLY_WAIT'))?.columnChanges).toBeUndefined();
      expect((await statusOf('ELDERLY_OK'))?.columnChanges).toBeUndefined();
      expect(await auditOf('SYNC_COLUMNS_CHANGED')).toEqual([]);
    });

    it('includes a computed column that an operator accepted as gone', async () => {
      await sync('ELDERLY_OK', FILES.ELDERLY_OK);
      await sync('NCDS', undefined);
      const accept = { acceptMissingColumns: true };
      await sync('ELDERLY_OK', without('ELDERLY_OK', 'ด้านที่ 3'), accept);
      await sync('NCDS', without('NCDS', 'ตำบล'), accept);

      const gone = (name: string) => ({ added: [], removed: [name] });
      expect((await statusOf('ELDERLY_OK'))?.columnChanges).toEqual(gone('ด้านที่ 3'));
      expect((await statusOf('NCDS'))?.columnChanges).toEqual(gone('ตำบล'));
      expect(await auditOf('SYNC_COLUMNS_CHANGED')).toHaveLength(2);
    });

    it('never names a national ID, also not as the source masks it', async () => {
      await sync('ELDERLY_WAIT', FILES.ELDERLY_WAIT);
      await sync('ELDERLY_WAIT', [...FILES.ELDERLY_WAIT, '11111111XXXXX']);
      expect((await statusOf('ELDERLY_WAIT'))?.columnChanges?.added).toEqual(['XXXXXXXXXXXXX']);
      expect((await auditOf('SYNC_COLUMNS_CHANGED')).join()).not.toContain('11111111');
    });
  });
});
