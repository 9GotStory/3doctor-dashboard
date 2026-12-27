import { describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import type { LogEntry } from '@/types/api';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE, UNAUTHORIZED_EVENT } from './api';
import { runBrowserSync, type SyncProgress } from './sync-client';

function buildXlsxArrayBuffer(rows: unknown[][]): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return new Uint8Array(out).slice().buffer;
}

function makeElderlyWaitWorkbook(): ArrayBuffer {
  return buildXlsxArrayBuffer([
    ['รายงานผู้สูงอายุรอคัดกรอง'],
    ['ปีงบประมาณ 2569'],
    ['ลำดับ', 'เลขบัตรประชาชน', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล', 'อสม.รับผิดชอบ'],
    [1, '1234567890123', 'นาย', 'ทดสอบ หนึ่ง', 'บ้านกลาง', 'อสม. หนึ่ง'],
    [2, '9876543210987', 'นาง', 'ทดสอบ สอง', 'บ้านหนุน', 'อสม. สอง'],
    [3, '1111111111111', 'นาย', 'ทดสอบ สาม', 'เตาปูน', 'อสม. สาม'],
  ]);
}

function makeElderlyOkWorkbook(): ArrayBuffer {
  return buildXlsxArrayBuffer([
    ['รายงานผู้สูงอายุคัดกรองแล้ว'],
    ['ปีงบประมาณ 2569'],
    ['ลำดับ', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'วัน/เดือน/ปี(เกิด)', 'ตำบล', 'สรุปผล', 'ผู้คัดกรอง', 'ผลการคัดกรอง'],
    ['', '', '', '', '', '', '', 'ด้านที่ 1'],
    [1, 'นาง', 'ทดสอบ สี่', '1955-05-01', 'บ้านกลาง', 'ปกติ', 'อสม. หนึ่ง', 'ปกติ'],
  ]);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('runBrowserSync (Sync Console client orchestrator)', () => {
  it('fetches raw xlsx, cuts full national IDs, uploads chunks with progress, commits, and streams colo logs', async () => {
    const xlsxBytes = makeElderlyWaitWorkbook();
    const calls: Array<{ url: string; body: unknown; csrf: string | null }> = [];
    const logs: LogEntry[] = [];
    const progressEvents: SyncProgress[] = [];

    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const headers = new Headers(init?.headers);
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ url, body: parsedBody, csrf: headers.get(CSRF_HEADER_NAME) });

      if (url === '/api/sync/fetch-raw') {
        return new Response(xlsxBytes, {
          status: 200,
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'X-CF-Colo': 'BKK',
            'X-Upstream-FileName': 'elderly-wait-2569.xlsx',
          },
        });
      }
      if (url === '/api/sync/touch') {
        return jsonResponse({
          matched: false,
          skipped: false,
          budgetYear: '2569',
          moduleKey: 'ELDERLY_WAIT',
          activeContentHash: '',
        });
      }
      if (url === '/api/sync/stage') {
        return jsonResponse(
          {
            runId: 'run-wait-1',
            budgetYear: '2569',
            moduleKey: 'ELDERLY_WAIT',
            status: 'staged',
          },
          201,
        );
      }
      if (url === '/api/sync/chunk') {
        const chunkBody = parsedBody as { rows: Array<{ record: Record<string, unknown> }> };
        // A full national ID never leaves the browser (ADR-0027)
        for (const row of chunkBody.rows) {
          expect(row.record['เลขบัตรประชาชน']).toMatch(/^\d{8}X{5}$/);
        }
        const totalSoFar = calls
          .filter((c) => c.url === '/api/sync/chunk')
          .reduce((sum, c) => sum + ((c.body as { rows: unknown[] }).rows?.length ?? 0), 0);
        return jsonResponse({
          runId: 'run-wait-1',
          inserted: chunkBody.rows.length,
          receivedRows: totalSoFar,
        });
      }
      if (url === '/api/sync/commit') {
        return jsonResponse({
          runId: 'run-wait-1',
          budgetYear: '2569',
          moduleKey: 'ELDERLY_WAIT',
          rowCount: 3,
          contentHash: 'a'.repeat(64),
          updatedAt: '20/12/2569 22:40',
          lastRun: '20/12/2569 22:40:00',
          lastStatus: '✅ สำเร็จ — 3 แถว',
        });
      }
      return jsonResponse({ error: 'unexpected' }, 404);
    });

    const result = await runBrowserSync({
      moduleKey: 'ELDERLY_WAIT',
      budgetYear: '2569',
      chunkSize: 2,
      fetchFn: fetchMock,
      onLog: (entry) => logs.push(entry),
      onProgress: (p) => progressEvents.push(p),
    });

    expect(result.success).toBe(true);
    expect(result.results).toEqual([
      {
        moduleKey: 'ELDERLY_WAIT',
        status: 'committed',
        rowCount: 3,
        updatedAt: '20/12/2569 22:40',
        colo: 'BKK',
      },
    ]);

    expect(calls.map((c) => c.url)).toEqual([
      '/api/sync/fetch-raw',
      '/api/sync/touch',
      '/api/sync/stage',
      '/api/sync/chunk',
      '/api/sync/chunk',
      '/api/sync/commit',
    ]);
    for (const c of calls) {
      expect(c.csrf).toBe(CSRF_HEADER_VALUE);
    }
    expect(calls[2]?.body).toMatchObject({
      titleLines: ['รายงานผู้สูงอายุรอคัดกรอง', 'ปีงบประมาณ 2569'],
      headers: ['ลำดับ', 'เลขบัตรประชาชน', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล', 'อสม.รับผิดชอบ'],
      cutIdCount: 3,
    });
    expect(JSON.stringify(calls)).not.toMatch(/\d{13}/);
    expect(logs.some((l) => l.msg.includes('เลขประจำตัวประชาชนเต็ม 13 หลัก 3 ช่อง'))).toBe(true);

    expect(logs.some((l) => l.msg.includes('colo=BKK'))).toBe(true);
    expect(logs.some((l) => l.msg.includes('ชุดที่ 1/2'))).toBe(true);
    expect(logs.some((l) => l.msg.includes('ชุดที่ 2/2'))).toBe(true);
    expect(progressEvents.some((p) => p.phase === 'uploading' && p.chunkIndex === 2)).toBe(true);
  });

  it('skips stage, chunk, and commit when /api/sync/touch reports unchanged contentHash', async () => {
    const xlsxBytes = makeElderlyOkWorkbook();
    const calledUrls: string[] = [];

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      calledUrls.push(url);
      if (url === '/api/sync/fetch-raw') {
        return new Response(xlsxBytes, {
          status: 200,
          headers: { 'X-CF-Colo': 'BKK', 'X-Upstream-FileName': 'elderly-ok.xlsx' },
        });
      }
      if (url === '/api/sync/touch') {
        return jsonResponse({
          matched: true,
          skipped: true,
          budgetYear: '2569',
          moduleKey: 'ELDERLY_OK',
          activeContentHash: 'b'.repeat(64),
          updatedAt: '20/12/2569 22:00',
        });
      }
      return jsonResponse({ error: 'should not be called' }, 500);
    });

    const result = await runBrowserSync({
      moduleKey: 'ELDERLY_OK',
      budgetYear: '2569',
      fetchFn: fetchMock,
    });

    expect(result.success).toBe(true);
    expect(result.results).toEqual([
      {
        moduleKey: 'ELDERLY_OK',
        status: 'skipped',
        rowCount: 1,
        updatedAt: '20/12/2569 22:00',
        colo: 'BKK',
      },
    ]);
    expect(calledUrls).toEqual(['/api/sync/fetch-raw', '/api/sync/touch']);
  });

  it('calls /api/sync/abort when a chunk upload fails mid-sync and preserves partial ELDERLY group execution', async () => {
    const waitBytes = makeElderlyWaitWorkbook();
    const okBytes = makeElderlyOkWorkbook();
    const calls: string[] = [];
    let abortPayload: unknown = null;

    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      calls.push(url);
      const body = init?.body ? JSON.parse(String(init.body)) : {};

      if (url === '/api/sync/fetch-raw') {
        const mod = (body as { moduleKey: string }).moduleKey;
        return new Response(mod === 'ELDERLY_WAIT' ? waitBytes : okBytes, {
          status: 200,
          headers: { 'X-CF-Colo': 'BKK', 'X-Upstream-FileName': `${mod}.xlsx` },
        });
      }
      if (url === '/api/sync/touch') {
        const mod = (body as { moduleKey: string }).moduleKey;
        return jsonResponse({
          matched: mod === 'ELDERLY_OK',
          skipped: mod === 'ELDERLY_OK',
          budgetYear: '2569',
          moduleKey: mod,
          activeContentHash: '',
        });
      }
      if (url === '/api/sync/stage') {
        return jsonResponse(
          {
            runId: 'run-fail-1',
            budgetYear: '2569',
            moduleKey: 'ELDERLY_WAIT',
            status: 'staged',
          },
          201,
        );
      }
      if (url === '/api/sync/chunk') {
        return jsonResponse(
          { error: { code: 'D1_ERROR', message: 'Simulated write failure' } },
          500,
        );
      }
      if (url === '/api/sync/abort') {
        abortPayload = body;
        return jsonResponse({ runId: 'run-fail-1', status: 'aborted' });
      }
      return jsonResponse({}, 404);
    });

    const result = await runBrowserSync({
      moduleKey: 'ELDERLY',
      budgetYear: '2569',
      fetchFn: fetchMock,
    });

    expect(result.success).toBe(false);
    expect(abortPayload).toMatchObject({ runId: 'run-fail-1' });
    expect(calls).not.toContain('/api/sync/commit');
    expect(result.results.map((r) => [r.moduleKey, r.status])).toEqual([
      ['ELDERLY_WAIT', 'failed'],
      ['ELDERLY_OK', 'skipped'],
    ]);
  });

  it('fails closed on invalid budgetYear and dispatches UNAUTHORIZED_EVENT on HTTP 401', async () => {
    await expect(
      runBrowserSync({
        moduleKey: 'NCDS',
        budgetYear: '2026',
        fetchFn: vi.fn<typeof fetch>(),
      }),
    ).rejects.toThrow(/budgetYear/i);

    const onUnauthorized = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    try {
      const fetchMock = vi.fn<typeof fetch>(async () =>
        jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Session expired' } }, 401),
      );
      await expect(
        runBrowserSync({
          moduleKey: 'NCDS',
          budgetYear: '2569',
          fetchFn: fetchMock,
        }),
      ).rejects.toMatchObject({ status: 401 });
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    }
  });

  it('retries POST /api/sync/fetch-raw once on transient HTTP 502 before succeeding', async () => {
    const xlsxBytes = makeElderlyOkWorkbook();
    let fetchRawAttempts = 0;
    const logs: LogEntry[] = [];

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === '/api/sync/fetch-raw') {
        fetchRawAttempts += 1;
        if (fetchRawAttempts === 1) {
          return new Response(
            JSON.stringify({
              error: {
                code: 'UPSTREAM_DOWNLOAD_FAILED',
                message: 'Upstream Excel download HTTP 522: error code: 522',
              },
            }),
            { status: 502, headers: { 'Content-Type': 'application/json', 'X-CF-Colo': 'BKK' } },
          );
        }
        return new Response(xlsxBytes, {
          status: 200,
          headers: { 'X-CF-Colo': 'BKK', 'X-Upstream-FileName': 'elderly-ok.xlsx' },
        });
      }
      if (url === '/api/sync/touch') {
        return jsonResponse({
          matched: true,
          skipped: true,
          budgetYear: '2570',
          moduleKey: 'ELDERLY_OK',
          activeContentHash: 'd'.repeat(64),
        });
      }
      return jsonResponse({}, 404);
    });

    const result = await runBrowserSync({
      moduleKey: 'ELDERLY_OK',
      budgetYear: '2570',
      fetchFn: fetchMock,
      retryDelayMs: 0,
      onLog: (entry) => logs.push(entry),
    });

    expect(result.success).toBe(true);
    expect(fetchRawAttempts).toBe(2);
    expect(logs.some((l) => l.msg.includes('ลองใหม่ครั้งที่ 2/2'))).toBe(true);
  });
});
