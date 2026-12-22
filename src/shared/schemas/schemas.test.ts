import { describe, expect, it } from 'vitest';
import {
  apiErrorEnvelopeSchema,
  authExchangeRequestSchema,
  authLogoutResponseSchema,
  authMeResponseSchema,
  authStartResponseSchema,
  budgetYearInputSchema,
  budgetYearSchema,
  budgetYearsResponseSchema,
  elderlyJsonResponseSchema,
  elderlyScreenedListResponseSchema,
  genericRecordSchema,
  healthResponseSchema,
  ncdsResponseSchema,
  roleSchema,
  stripForbiddenPiiFields,
  syncAbortRequestSchema,
  syncAbortResponseSchema,
  syncChunkRequestSchema,
  syncChunkResponseSchema,
  syncCommitRequestSchema,
  syncCommitResponseSchema,
  syncFetchRawRequestSchema,
  syncStageRequestSchema,
  syncStageResponseSchema,
  syncStatusResponseSchema,
  syncTouchRequestSchema,
  syncTouchResponseSchema,
  tambonsResponseSchema,
} from './index';

const SYNTH_HASH = 'a'.repeat(64);

describe('common & auth schemas', () => {
  it('validates roles, budget years, health, and error envelopes', () => {
    expect(roleSchema.parse('SUPER_ADMIN')).toBe('SUPER_ADMIN');
    expect(roleSchema.parse('ADMIN')).toBe('ADMIN');
    expect(roleSchema.safeParse('GUEST').success).toBe(false);

    expect(budgetYearInputSchema.parse(2570)).toBe('2570');
    expect(budgetYearInputSchema.parse(' 2569 ')).toBe('2569');
    expect(budgetYearInputSchema.safeParse('2026').success).toBe(false);
    expect(budgetYearInputSchema.safeParse('USERS').success).toBe(false);
    expect(budgetYearSchema.safeParse('2570').success).toBe(true);
    expect(budgetYearSchema.safeParse(' 2570 ').success).toBe(false);

    expect(
      healthResponseSchema.parse({ ok: true, env: 'local', database: 'connected', colo: 'BKK' }),
    ).toEqual({ ok: true, env: 'local', database: 'connected', colo: 'BKK' });

    expect(
      apiErrorEnvelopeSchema.parse({ error: { code: 'UNAUTHORIZED', message: 'Not signed in' } }),
    ).toEqual({ error: { code: 'UNAUTHORIZED', message: 'Not signed in' } });
  });

  it('validates auth start, exchange, and me payloads', () => {
    expect(
      authStartResponseSchema.parse({
        authUrl: 'https://accounts.google.com/o/oauth2/v2/auth?state=abc',
        state: 'state-123',
      }).state,
    ).toBe('state-123');

    expect(authExchangeRequestSchema.safeParse({ code: 'abc', state: 'xyz' }).success).toBe(true);
    expect(authExchangeRequestSchema.safeParse({ code: '', state: 'xyz' }).success).toBe(false);

    expect(
      authMeResponseSchema.parse({
        authorized: true,
        email: 'user@example.com',
        role: 'UNIT_ADMIN',
        tambon: 'บ้านกลาง',
      }).role,
    ).toBe('UNIT_ADMIN');

    expect(authLogoutResponseSchema.parse({ ok: true })).toEqual({ ok: true });
  });
});

describe('dashboard API response schemas', () => {
  it('validates budgetYears, tambons, ncds, elderly, and elderly screened responses', () => {
    expect(
      budgetYearsResponseSchema.parse({
        currentBudgetYear: '2570',
        defaultBudgetYear: '2569',
        availableYears: ['2570', '2569'],
        syncedYears: ['2569'],
      }).defaultBudgetYear,
    ).toBe('2569');

    expect(
      tambonsResponseSchema.parse({
        budgetYear: '2569',
        tambons: ['บ้านกลาง', 'บ้านหนุน'],
      }).tambons,
    ).toHaveLength(2);

    expect(
      ncdsResponseSchema.parse({
        budgetYear: '2569',
        updatedAt: '30/09/2569 17:00',
        lastStatus: '✅ สำเร็จ — 1 แถว',
        total: 1,
        records: [{ คำนำหน้า: 'นาง', 'ชื่อ-นามสกุล': 'ทด** หน***', ตำบล: 'บ้านกลาง' }],
      }).total,
    ).toBe(1);

    expect(
      elderlyJsonResponseSchema.parse({
        budgetYear: '2569',
        wait: {
          updatedAt: '30/09/2569 17:02',
          lastStatus: '✅ สำเร็จ — 1 แถว',
          total: 1,
          records: [{ คำนำหน้า: 'นาย', 'ชื่อ-นามสกุล': 'ตัว**** หน***', ตำบล: 'บ้านกลาง' }],
        },
        screened: {
          total: 2,
          updatedAt: '30/09/2569 17:03',
          lastStatus: '✅ สำเร็จ — 2 แถว',
          summary: {
            normal: 1,
            risk: 1,
            tambons: [{ name: 'บ้านกลาง', normal: 1, risk: 1 }],
            dimCounts: { 'ผลการคัดกรอง_ด้านที่ 1': { total: 2, risk: 0 } },
          },
        },
        allTambons: ['บ้านกลาง'],
      }).screened.total,
    ).toBe(2);

    expect(
      elderlyScreenedListResponseSchema.parse({
        budgetYear: '2569',
        records: [
          {
            prefix: 'นาง',
            name: 'ตัว**** คัด******',
            birth: '2492',
            tambon: 'บ้านกลาง',
            screener: 'ทด** หน***',
          },
        ],
        total: 1,
        page: 1,
        pages: 1,
      }).page,
    ).toBe(1);
  });

  it('rejects เลขบัตรประชาชน in genericRecordSchema and dashboard records (PDPA Data Minimization)', () => {
    const withPid = {
      คำนำหน้า: 'นาย',
      เลขบัตรประชาชน: '1234567890123',
      'ชื่อ-นามสกุล': 'ตัวอย่าง หนึ่ง',
      ตำบล: 'บ้านกลาง',
    };
    expect(genericRecordSchema.safeParse(withPid).success).toBe(false);

    const withSpacedPid = {
      ' เลขบัตรประชาชน ': '1234567890123',
      ตำบล: 'บ้านกลาง',
    };
    expect(genericRecordSchema.safeParse(withSpacedPid).success).toBe(false);

    // stripForbiddenPiiFields removes เลขบัตรประชาชน AND blocks prototype pollution
    const hostile = JSON.parse(
      '{"__proto__":{"isAdmin":true},"constructor":"bad","เลขบัตรประชาชน":"1234567890123","ตำบล":"บ้านกลาง"}',
    ) as Record<string, unknown>;
    const cleaned = stripForbiddenPiiFields(hostile);
    expect(cleaned).toEqual({ ตำบล: 'บ้านกลาง' });
    expect(Object.getPrototypeOf(cleaned)).toBe(Object.prototype);
    expect((cleaned as { isAdmin?: boolean }).isAdmin).toBeUndefined();
  });
});

describe('chunked sync schemas', () => {
  it('validates fetch-raw, touch, stage, commit, abort, and sync status payloads', () => {
    expect(syncFetchRawRequestSchema.parse({ moduleKey: 'NCDS', budgetYear: 2570 })).toEqual({
      moduleKey: 'NCDS',
      budgetYear: '2570',
    });

    expect(
      syncTouchRequestSchema.parse({
        moduleKey: 'CARB',
        budgetYear: '2570',
        contentHash: SYNTH_HASH,
        source: 'runner',
        colo: 'BKK',
      }).contentHash,
    ).toBe(SYNTH_HASH);

    expect(
      syncStageRequestSchema.parse({
        moduleKey: 'ELDERLY_WAIT',
        budgetYear: '2570',
        contentHash: SYNTH_HASH,
        expectedRows: 250,
      }).expectedRows,
    ).toBe(250);

    expect(syncCommitRequestSchema.safeParse({ runId: 'run-1' }).success).toBe(true);
    expect(
      syncAbortRequestSchema.safeParse({ runId: 'run-1', reason: 'upstream timeout' }).success,
    ).toBe(true);

    expect(
      syncStatusResponseSchema.parse({
        budgetYear: '2569',
        currentBudgetYear: '2570',
        availableYears: ['2570', '2569'],
        syncedYears: ['2569'],
        NCDS: { updatedAt: '30/09/2569 17:00', lastStatus: '✅ สำเร็จ — 2 แถว' },
      }).budgetYear,
    ).toBe('2569');

    expect(
      syncTouchResponseSchema.parse({
        matched: true,
        skipped: true,
        budgetYear: '2570',
        moduleKey: 'CARB',
        activeContentHash: SYNTH_HASH,
      }).skipped,
    ).toBe(true);

    expect(
      syncStageResponseSchema.parse({
        runId: 'run-1',
        budgetYear: '2570',
        moduleKey: 'CARB',
        status: 'staged',
      }).status,
    ).toBe('staged');

    expect(
      syncChunkResponseSchema.parse({
        runId: 'run-1',
        inserted: 250,
        receivedRows: 250,
      }).receivedRows,
    ).toBe(250);

    expect(
      syncCommitResponseSchema.parse({
        runId: 'run-1',
        budgetYear: '2570',
        moduleKey: 'CARB',
        rowCount: 250,
        contentHash: SYNTH_HASH,
        updatedAt: '01/10/2570 08:00',
        lastRun: '01/10/2570 08:00:00',
        lastStatus: '✅ สำเร็จ — 250 แถว',
      }).rowCount,
    ).toBe(250);

    expect(
      syncAbortResponseSchema.parse({
        runId: 'run-1',
        status: 'aborted',
      }).status,
    ).toBe('aborted');
  });

  it('validates ELDERLY_WAIT and ELDERLY_OK chunks and rejects เลขบัตรประชาชน', () => {
    const validWaitChunk = syncChunkRequestSchema.safeParse({
      runId: 'run-wait-1',
      moduleKey: 'ELDERLY_WAIT',
      rows: [
        {
          rowIndex: 0,
          tambon: 'บ้านกลาง',
          record: { ลำดับ: 1, คำนำหน้า: 'นาย', 'ชื่อ-นามสกุล': 'ตัวอย่าง หนึ่ง', ตำบล: 'บ้านกลาง' },
        },
      ],
    });
    expect(validWaitChunk.success).toBe(true);

    const forbiddenWaitChunk = syncChunkRequestSchema.safeParse({
      runId: 'run-wait-2',
      moduleKey: 'ELDERLY_WAIT',
      rows: [
        {
          rowIndex: 0,
          tambon: 'บ้านกลาง',
          record: { ลำดับ: 1, เลขบัตรประชาชน: '1234567890123', ตำบล: 'บ้านกลาง' },
        },
      ],
    });
    expect(forbiddenWaitChunk.success).toBe(false);

    const validOkChunk = syncChunkRequestSchema.safeParse({
      runId: 'run-ok-1',
      moduleKey: 'ELDERLY_OK',
      rows: [
        {
          rowIndex: 0,
          tambon: 'บ้านกลาง',
          prefix: 'นาง',
          full_name: 'ตัวอย่าง คัดกรองหนึ่ง',
          birth_year_be: '2492',
          summary_result: 'ปกติ',
          screener: 'ทดสอบ หนึ่ง',
          dim1: 'ปกติ',
          dim2: 'ปกติ',
          dim3: 'ปกติ',
          dim4: 'ปกติ',
          dim5: 'ปกติ',
          dim6: 'ปกติ',
          dim7: 'ปกติ',
          dim8: 'ปกติ',
          dim9: 'ปกติ',
        },
      ],
    });
    expect(validOkChunk.success).toBe(true);

    // Extra field (e.g., เลขบัตรประชาชน) on strict ELDERLY_OK row must be rejected
    const extraFieldOkChunk = syncChunkRequestSchema.safeParse({
      runId: 'run-ok-2',
      moduleKey: 'ELDERLY_OK',
      rows: [
        {
          rowIndex: 0,
          tambon: 'บ้านกลาง',
          prefix: 'นาง',
          full_name: 'ตัวอย่าง คัดกรองหนึ่ง',
          birth_year_be: '2492',
          summary_result: 'ปกติ',
          screener: 'ทดสอบ หนึ่ง',
          dim1: 'ปกติ',
          dim2: 'ปกติ',
          dim3: 'ปกติ',
          dim4: 'ปกติ',
          dim5: 'ปกติ',
          dim6: 'ปกติ',
          dim7: 'ปกติ',
          dim8: 'ปกติ',
          dim9: 'ปกติ',
          เลขบัตรประชาชน: '1234567890123',
        },
      ],
    });
    expect(extraFieldOkChunk.success).toBe(false);
  });

  it('rejects malformed contentHash and oversized chunks', () => {
    expect(
      syncStageRequestSchema.safeParse({
        moduleKey: 'NCDS',
        budgetYear: '2570',
        contentHash: 'not-a-sha256',
        expectedRows: 1,
      }).success,
    ).toBe(false);

    const oversizedRows = Array.from({ length: 501 }, (_, rowIndex) => ({
      rowIndex,
      tambon: 'บ้านกลาง',
      record: { ตำบล: 'บ้านกลาง' },
    }));
    expect(
      syncChunkRequestSchema.safeParse({
        runId: 'run-big',
        moduleKey: 'NCDS',
        rows: oversizedRows,
      }).success,
    ).toBe(false);
  });
});
