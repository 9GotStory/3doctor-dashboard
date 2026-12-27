// @vitest-environment node
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import { afterEach, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runnerScript = path.join(repoRoot, 'scripts', 'th-sync-runner.mjs');

const activeServers: http.Server[] = [];

afterEach(async () => {
  while (activeServers.length > 0) {
    const server = activeServers.pop();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
});

function buildSyntheticWorkbookBuffer(rows: unknown[][]): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function startMockServer(
  handler: (
    req: http.IncomingMessage,
    body: string,
    res: http.ServerResponse,
  ) => void | Promise<void>,
): Promise<string> {
  const server = http.createServer(async (req, res) => {
    try {
      const body = await readBody(req);
      await handler(req, body, res);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'ERR', message: String(err) } }));
    }
  });
  activeServers.push(server);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind mock HTTP server');
  }
  return `http://127.0.0.1:${addr.port}`;
}

function runRunnerCli(
  args: string[],
  envOverrides: Record<string, string>,
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [runnerScript, ...args], {
      cwd: repoRoot,
      env: {
        ...process.env,
        WORKER_URL: '',
        SYNC_RUNNER_TOKEN: '',
        SYNC_NOW_ISO: '',
        ...envOverrides,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ status: code, stdout, stderr }));
  });
}

describe('th-sync-runner.mjs', () => {
  it('auto-detects Oct-1 Thai fiscal year rollover, cuts full national IDs, chunks rows, and commits', async () => {
    const waitWorkbook = buildSyntheticWorkbookBuffer([
      ['รายงานผู้สูงอายุรอคัดกรอง'],
      [''],
      ['ลำดับ', 'เลขบัตรประชาชน', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล', 'อสม.รับผิดชอบ'],
      [1, '1234567890123', 'นาย', 'ทดสอบ หนึ่ง', 'บ้านกลาง', 'อสม. หนึ่ง'],
      [2, '9876543210987', 'นาง', 'ทดสอบ สอง', 'บ้านหนุน', 'อสม. สอง'],
      [3, '1111111111111', 'นาย', 'ทดสอบ สาม', 'เตาปูน', 'อสม. สาม'],
    ]);

    const seenCalls: Array<{ path: string; auth: string; json?: Record<string, unknown> }> = [];

    const url = await startMockServer((req, body, res) => {
      const reqPath = req.url ?? '/';
      const auth = req.headers.authorization ?? '';
      const json = body ? (JSON.parse(body) as Record<string, unknown>) : undefined;
      seenCalls.push({ path: reqPath, auth, json });

      if (reqPath === '/api/sync/fetch-raw') {
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'X-CF-Colo': 'BKK',
          'X-Upstream-FileName': 'elderly_wait_2570.xlsx',
        });
        res.end(waitWorkbook);
        return;
      }
      if (reqPath === '/api/sync/touch') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ matched: false, skipped: false }));
        return;
      }
      if (reqPath === '/api/sync/stage') {
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ runId: 'run-wait-1', status: 'staged' }));
        return;
      }
      if (reqPath === '/api/sync/chunk') {
        const rows = (json?.rows as Array<{ record: Record<string, unknown> }>) ?? [];
        // A full national ID never leaves the runner (ADR-0027)
        for (const r of rows) {
          if (!/^\d{8}X{5}$/.test(String(r.record['เลขบัตรประชาชน']))) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: { code: 'FORBIDDEN_PII_FIELD', message: 'PII' } }));
            return;
          }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({ runId: 'run-wait-1', inserted: rows.length, receivedRows: rows.length }),
        );
        return;
      }
      if (reqPath === '/api/sync/commit') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({ runId: 'run-wait-1', rowCount: 3, updatedAt: '01/10/2570 00:05' }),
        );
        return;
      }
      res.writeHead(404).end();
    });

    const token = 'synthetic-cli-runner-secret';
    const result = await runRunnerCli(
      [
        '--module',
        'ELDERLY_WAIT',
        '--chunk-size',
        '2',
        '--now',
        '2026-10-01T00:05:00+07:00',
        '--retry-delay-ms',
        '0',
        '--inter-module-delay-ms',
        '0',
      ],
      {
        WORKER_URL: url,
        SYNC_RUNNER_TOKEN: token,
      },
    );

    expect(result.status).toBe(0);
    // Oct 1 2026 ICT -> Thai fiscal year 2570
    expect(seenCalls[0]?.path).toBe('/api/sync/fetch-raw');
    expect(seenCalls[0]?.auth).toBe(`Bearer ${token}`);
    expect(seenCalls[0]?.json).toEqual({ moduleKey: 'ELDERLY_WAIT', budgetYear: '2570' });

    // 3 rows with chunkSize=2 -> 2 chunk calls + 1 commit
    const chunkCalls = seenCalls.filter((c) => c.path === '/api/sync/chunk');
    expect(chunkCalls).toHaveLength(2);
    expect(seenCalls.some((c) => c.path === '/api/sync/commit')).toBe(true);
    expect(seenCalls.find((c) => c.path === '/api/sync/stage')?.json).toMatchObject({
      titleLines: ['รายงานผู้สูงอายุรอคัดกรอง', ''],
      headers: ['ลำดับ', 'เลขบัตรประชาชน', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล', 'อสม.รับผิดชอบ'],
      cutIdCount: 3,
    });
    expect(result.stderr).toContain('3 cells held a full 13-digit national ID');

    // Logs must never contain the bearer token or national IDs
    expect(result.stdout + result.stderr).not.toContain(token);
    expect(result.stdout + result.stderr).not.toContain('12345678');
  });

  it('skips staging and chunking when /api/sync/touch matches contentHash', async () => {
    const ncdsWorkbook = buildSyntheticWorkbookBuffer([
      ['รายงาน NCDs'],
      [''],
      ['คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล'],
      ['นาง', 'ทดสอบ หนึ่ง', 'บ้านกลาง'],
    ]);

    const paths: string[] = [];
    const url = await startMockServer((req, _body, res) => {
      const reqPath = req.url ?? '/';
      paths.push(reqPath);
      if (reqPath === '/api/sync/fetch-raw') {
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'X-CF-Colo': 'BKK',
          'X-Upstream-FileName': 'ncds_2569.xlsx',
        });
        res.end(ncdsWorkbook);
        return;
      }
      if (reqPath === '/api/sync/touch') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ matched: true, skipped: true }));
        return;
      }
      res.writeHead(500).end();
    });

    const result = await runRunnerCli(
      ['--module', 'NCDS', '--year', '2569', '--retry-delay-ms', '0'],
      {
        WORKER_URL: url,
        SYNC_RUNNER_TOKEN: 'synthetic-token-touch',
      },
    );

    expect(result.status).toBe(0);
    expect(paths).toEqual(['/api/sync/fetch-raw', '/api/sync/touch']);
  });

  it('retries failed attempts, calls /api/sync/abort on chunk failure, and masks PII in error logs', async () => {
    const ncdsWorkbook = buildSyntheticWorkbookBuffer([
      ['รายงาน NCDs'],
      [''],
      ['คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล'],
      ['นาง', 'ทดสอบ หนึ่ง', 'บ้านกลาง'],
    ]);

    let attemptCount = 0;
    let abortCalled = false;

    const url = await startMockServer((req, _body, res) => {
      const reqPath = req.url ?? '/';
      if (reqPath === '/api/sync/fetch-raw') {
        attemptCount += 1;
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'X-CF-Colo': 'BKK',
        });
        res.end(ncdsWorkbook);
        return;
      }
      if (reqPath === '/api/sync/touch') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ matched: false, skipped: false }));
        return;
      }
      if (reqPath === '/api/sync/stage') {
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ runId: `run-${attemptCount}`, status: 'staged' }));
        return;
      }
      if (reqPath === '/api/sync/chunk') {
        if (attemptCount === 1) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              error: { code: 'ERR', message: 'Failure near 1234567890123 and 0812345678' },
            }),
          );
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ runId: `run-${attemptCount}`, inserted: 1, receivedRows: 1 }));
        return;
      }
      if (reqPath === '/api/sync/abort') {
        abortCalled = true;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ runId: 'run-1', status: 'aborted' }));
        return;
      }
      if (reqPath === '/api/sync/commit') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            runId: `run-${attemptCount}`,
            rowCount: 1,
            updatedAt: '20/12/2569 18:00',
          }),
        );
        return;
      }
      res.writeHead(404).end();
    });

    const result = await runRunnerCli(
      ['--module', 'NCDS', '--year', '2569', '--max-retries', '2', '--retry-delay-ms', '0'],
      {
        WORKER_URL: url,
        SYNC_RUNNER_TOKEN: 'synthetic-retry-token',
      },
    );

    expect(result.status).toBe(0);
    expect(attemptCount).toBe(2);
    expect(abortCalled).toBe(true);
    expect(result.stderr).not.toContain('1234567890123');
    expect(result.stderr).not.toContain('0812345678');
  });

  it('runs --module PERSONAL 2-stage resumable list + detail sync with detail-limit and rolling refresh flags', async () => {
    const seen: Array<{ path: string; body: Record<string, unknown> }> = [];
    let listCall = 0;
    let detailCall = 0;

    const url = await startMockServer((req, body, res) => {
      const reqPath = req.url ?? '/';
      const parsed = body ? (JSON.parse(body) as Record<string, unknown>) : {};
      seen.push({ path: reqPath, body: parsed });

      if (reqPath === '/api/sync/personal/sync-list-batch') {
        listCall += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            scanId: 'scan-test-1',
            syncedAt: `2027-01-09T20:0${listCall}:00.000Z`,
            start: parsed.start,
            nextStart: listCall === 1 ? 500 : 800,
            recordsTotal: 800,
            pagesFetched: 1,
            rowsScanned: listCall === 1 ? 500 : 300,
            rowsWritten: 10,
            rowsSkipped: listCall === 1 ? 490 : 290,
            deactivatedCount: listCall === 2 ? 2 : 0,
            completed: listCall === 2,
            hasMore: listCall === 1,
            colo: 'BKK',
          }),
        );
        return;
      }

      if (reqPath === '/api/sync/personal/sync-detail-batch') {
        detailCall += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            start: parsed.start,
            nextStart: detailCall === 1 ? 3 : 4,
            enrichedCount: detailCall === 1 ? 12 : 9,
            writtenCount: detailCall === 1 ? 12 : 9,
            failedCount: detailCall === 1 ? 3 : 1,
            hasMore: true,
            colo: 'BKK',
          }),
        );
        return;
      }

      if (reqPath === '/api/sync/personal/snapshot') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ saved: true, snapshotDate: '2027-01-10', unitCount: 18 }));
        return;
      }

      res.writeHead(404).end();
    });

    const result = await runRunnerCli(
      [
        '--module',
        'PERSONAL',
        '--detail-batch-size',
        '15',
        '--detail-limit',
        '25',
        '--refresh-older-than-days',
        '30',
        '--batch-delay-ms',
        '0',
      ],
      {
        WORKER_URL: url,
        SYNC_RUNNER_TOKEN: 'synthetic-personal-cli-token',
      },
    );

    expect(result.status).toBe(0);
    expect(listCall).toBe(2);
    expect(detailCall).toBe(2);
    // Second list batch carries scanId from first batch
    expect(seen[1]?.body.scanId).toBe('scan-test-1');
    // Failed people count towards the limit too: it caps the upstream requests (25 - 12 - 3 = 10)
    expect(seen.slice(2, 4).map((call) => call.body)).toEqual([
      { start: 0, maxModals: 15, refreshOlderThanDays: 30 },
      { start: 3, maxModals: 10, refreshOlderThanDays: 30 },
    ]);
    expect(result.stdout).toContain('Reached --detail-limit=25');
    // The weekly limit is how a refresh normally ends. The Worker decides whether it was complete
    expect(seen.slice(4)).toEqual([
      {
        path: '/api/sync/personal/snapshot',
        body: { refreshStartedAt: '2027-01-09T20:01:00.000Z' },
      },
    ]);
    expect(result.stdout).toContain('Saved totals of 18 units for 2027-01-10');
  });

  /** A small registry refresh. `snapshot` answers the last request, and `detailStatus` the details. */
  async function refreshRegistry(
    args: string[],
    {
      snapshotStatus = 200,
      detailStatus = 200,
    }: { snapshotStatus?: number; detailStatus?: number },
  ) {
    const paths: string[] = [];
    const url = await startMockServer((req, _body, res) => {
      const reqPath = req.url ?? '/';
      paths.push(reqPath.split('/').at(-1)!);
      const isSnapshot = reqPath.endsWith('/snapshot');
      const isDetail = reqPath.endsWith('/sync-detail-batch');
      res.writeHead(isSnapshot ? snapshotStatus : isDetail ? detailStatus : 200, {
        'Content-Type': 'application/json',
      });
      res.end(
        JSON.stringify({
          scanId: 'scan-small',
          syncedAt: '2027-01-09T20:01:00.000Z',
          saved: false,
          nextStart: isDetail ? 0 : 30,
          recordsTotal: 30,
          rowsScanned: 30,
          enrichedCount: 2,
          failedCount: 0,
          completed: true,
          hasMore: false,
          colo: 'BKK',
          error: { code: 'SYNTHETIC', message: 'synthetic failure' },
        }),
      );
    });
    const result = await runRunnerCli(
      [...args, '--batch-delay-ms', '0', '--retry-delay-ms', '0', '--max-retries', '1'],
      { WORKER_URL: url, SYNC_RUNNER_TOKEN: 'synthetic-snapshot-token' },
    );
    return { result, paths };
  }

  it('does not fail the refresh when the snapshot fails', async () => {
    const { result, paths } = await refreshRegistry(['--module', 'PERSONAL'], {
      snapshotStatus: 500,
    });
    expect(result.status).toBe(0);
    expect(paths).toEqual(['sync-list-batch', 'sync-detail-batch', 'snapshot']);
    expect(result.stderr).toContain('[PERSONAL_SNAPSHOT] Failed');
  });

  it('says so when the Worker finds the refresh incomplete', async () => {
    const { result, paths } = await refreshRegistry(['--module', 'PERSONAL'], {});
    expect(result.status).toBe(0);
    expect(paths.filter((path) => path === 'snapshot')).toHaveLength(1);
    expect(result.stderr).toContain('[PERSONAL_SNAPSHOT] Not saved');
  });

  it.each([
    ['a refresh that failed', ['--module', 'PERSONAL'], 500],
    ['the list alone', ['--module', 'PERSONAL_LIST'], 200],
    ['details alone', ['--module', 'PERSONAL_DETAIL'], 200],
    ['a part of the list', ['--module', 'PERSONAL', '--list-limit', '30'], 200],
  ])('asks for no snapshot after %s', async (_name, args, detailStatus) => {
    const { paths } = await refreshRegistry(args, { detailStatus });
    expect(paths).not.toContain('snapshot');
  });

  it('sends one fixed cut-off for every batch of a --force-refresh run', async () => {
    const cutOffs: unknown[] = [];
    const url = await startMockServer((_req, body, res) => {
      cutOffs.push((JSON.parse(body) as Record<string, unknown>).refreshBefore);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          start: 0,
          nextStart: 0,
          enrichedCount: 15,
          writtenCount: 0,
          failedCount: 0,
          hasMore: cutOffs.length < 3,
          colo: 'BKK',
        }),
      );
    });

    const before = Date.now();
    const result = await runRunnerCli(
      ['--module', 'PERSONAL_DETAIL', '--force-refresh', '--batch-delay-ms', '5'],
      { WORKER_URL: url, SYNC_RUNNER_TOKEN: 'synthetic-force-refresh-token' },
    );

    expect(result.status).toBe(0);
    expect(cutOffs).toHaveLength(3);
    expect(new Set(cutOffs).size).toBe(1);
    const cutOffMs = Date.parse(String(cutOffs[0]));
    expect(cutOffMs).toBeGreaterThanOrEqual(before);
    expect(cutOffMs).toBeLessThanOrEqual(Date.now());
  });

  it('fails the run when upstream details are down, so that the timer retries and alerts', async () => {
    let batches = 0;
    const url = await startMockServer((_req, body, res) => {
      batches += 1;
      const { start, maxModals } = JSON.parse(body) as { start: number; maxModals: number };
      // Batch 5 still works. From batch 6 on, nobody can be fetched.
      const failedCount = batches === 5 ? 0 : maxModals;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          start,
          nextStart: start + failedCount,
          enrichedCount: maxModals - failedCount,
          writtenCount: 0,
          failedCount,
          hasMore: true,
          colo: 'BKK',
        }),
      );
    });

    const result = await runRunnerCli(
      ['--module', 'PERSONAL_DETAIL', '--detail-limit', '1000', '--batch-delay-ms', '0'],
      { WORKER_URL: url, SYNC_RUNNER_TOKEN: 'synthetic-outage-token' },
    );

    expect(result.status).toBe(1);
    expect(batches).toBe(15);
    expect(result.stderr).toContain('10 batches in a row');
  });

  it('refuses --start-offset for PERSONAL_DETAIL, which has no list position', async () => {
    const result = await runRunnerCli(['--module', 'PERSONAL_DETAIL', '--start-offset', '500'], {
      WORKER_URL: 'http://127.0.0.1:9',
      SYNC_RUNNER_TOKEN: 'synthetic-offset-token',
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('--start-offset applies only to the list scan');
  });

  it('supports --module PERSONAL_LIST --list-limit for quota-safe multi-day backfill with fullScan=false', async () => {
    const calls: Array<Record<string, unknown>> = [];

    const url = await startMockServer((req, body, res) => {
      if (req.url === '/api/sync/personal/sync-list-batch') {
        const parsed = body ? (JSON.parse(body) as Record<string, unknown>) : {};
        calls.push(parsed);
        const start = Number(parsed.start ?? 0);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            scanId: 'scan-chunked',
            start,
            nextStart: start + 500,
            recordsTotal: 32669,
            pagesFetched: 1,
            rowsScanned: 500,
            rowsWritten: 500,
            rowsSkipped: 0,
            deactivatedCount: 0,
            completed: false,
            hasMore: true,
            colo: 'BKK',
          }),
        );
        return;
      }
      res.writeHead(404).end();
    });

    const result = await runRunnerCli(
      [
        '--module',
        'PERSONAL_LIST',
        '--list-limit',
        '1000',
        '--page-length',
        '500',
        '--batch-delay-ms',
        '0',
      ],
      {
        WORKER_URL: url,
        SYNC_RUNNER_TOKEN: 'synthetic-personal-list-limit-token',
      },
    );

    expect(result.status).toBe(0);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.fullScan).toBe(false);
    expect(calls[1]?.fullScan).toBe(false);
    expect(calls[1]?.start).toBe(500);
    expect(result.stdout).toContain('Reached --list-limit=1000');
    expect(result.stdout).toContain('--start-offset 1000');
  });

  it('fails closed when WORKER_URL, SYNC_RUNNER_TOKEN, or --year is invalid', async () => {
    const missingEnv = await runRunnerCli(['--module', 'NCDS'], {});
    expect(missingEnv.status).toBe(1);

    const badYear = await runRunnerCli(['--module', 'NCDS', '--year', '2026'], {
      WORKER_URL: 'https://worker.example.test',
      SYNC_RUNNER_TOKEN: 'synthetic-token',
    });
    expect(badYear.status).toBe(1);
    expect(badYear.stderr).toContain('Invalid --year');
  });
});

describe('th-sync-runner.mjs --force (Forced Re-Resolve, #48)', () => {
  const syntheticWorkbook = buildSyntheticWorkbookBuffer([
    ['รายงาน NCDs'],
    [''],
    ['คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล'],
    ['นาง', 'ทดสอบ หนึ่ง', 'บ้านกลาง'],
    ['นาย', 'ทดสอบ สอง', 'บ้านหนุน'],
  ]);

  /** Mock Worker whose `/touch` reports unchanged data by default, as in a re-resolve run. */
  async function startMockWorker({ unchanged = true, failChunk = false } = {}) {
    const calls: Array<{ path: string; json: Record<string, unknown> }> = [];
    const url = await startMockServer((req, body, res) => {
      const reqPath = req.url ?? '/';
      calls.push({ path: reqPath, json: JSON.parse(body) as Record<string, unknown> });
      if (reqPath === '/api/sync/fetch-raw') {
        res.writeHead(200, { 'X-CF-Colo': 'BKK' });
        res.end(syntheticWorkbook);
        return;
      }
      const failed = failChunk && reqPath === '/api/sync/chunk';
      const replies: Record<string, unknown> = {
        '/api/sync/touch': { matched: unchanged, skipped: unchanged },
        '/api/sync/stage': { runId: 'run-force', status: 'staged' },
        '/api/sync/chunk': { runId: 'run-force', inserted: 2, receivedRows: 2 },
        '/api/sync/commit': { runId: 'run-force', rowCount: 2, updatedAt: '24/12/2569 09:00' },
        '/api/sync/abort': { runId: 'run-force', status: 'aborted' },
      };
      res.writeHead(failed ? 500 : 200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify(
          failed ? { error: { code: 'ERR', message: 'chunk failed' } } : replies[reqPath],
        ),
      );
    });
    return { url, calls, paths: () => calls.map((c) => c.path) };
  }

  function runForce(url: string, args: string[]) {
    return runRunnerCli(
      [...args, '--force', '--retry-delay-ms', '0', '--inter-module-delay-ms', '0'],
      { WORKER_URL: url, SYNC_RUNNER_TOKEN: 'synthetic-force-token' },
    );
  }

  it('commits unchanged data without calling /api/sync/touch and logs the forced run', async () => {
    const worker = await startMockWorker();

    const result = await runForce(worker.url, ['--module', 'NCDS', '--year', '2569']);

    expect(result.status).toBe(0);
    expect(worker.paths()).toEqual([
      '/api/sync/fetch-raw',
      '/api/sync/stage',
      '/api/sync/chunk',
      '/api/sync/commit',
    ]);
    expect(worker.calls[1]?.json).toMatchObject({ moduleKey: 'NCDS', budgetYear: '2569' });
    expect(result.stderr).toContain('Forced Re-Resolve');
  });

  it.each([
    ['missing --module', [], false],
    ['ALL', ['--module', 'ALL'], false],
    ['an unknown module', ['--module', 'NOPE'], false],
    ['PERSONAL', ['--module', 'PERSONAL'], true],
    ['PERSONAL_LIST', ['--module', 'PERSONAL_LIST'], true],
    ['PERSONAL_DETAIL', ['--module', 'PERSONAL_DETAIL'], true],
  ])('rejects %s before any network request', async (_label, moduleArgs, pointsToForceRefresh) => {
    const worker = await startMockWorker();

    const result = await runForce(worker.url, [...moduleArgs, '--year', '2569']);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('--force requires an explicit --module');
    expect(result.stderr.includes('--force-refresh')).toBe(pointsToForceRefresh);
    expect(worker.calls).toHaveLength(0);
  });

  it('accepts --module ELDERLY as both elderly datasets', async () => {
    const worker = await startMockWorker();

    await runForce(worker.url, ['--module', 'ELDERLY', '--year', '2569', '--dry-run']);

    expect(worker.calls.map((c) => c.json.moduleKey)).toEqual(['ELDERLY_WAIT', 'ELDERLY_OK']);
  });

  it('only fetches and parses with --dry-run', async () => {
    const worker = await startMockWorker();

    const result = await runForce(worker.url, ['--module', 'NCDS', '--year', '2569', '--dry-run']);

    expect(result.status).toBe(0);
    expect(worker.paths()).toEqual(['/api/sync/fetch-raw']);
    expect(result.stdout).toContain('would stage & commit 2 rows');
    expect(result.stderr).toContain('nothing will be staged');
  });

  it('still checks /api/sync/touch for --dry-run without --force', async () => {
    const worker = await startMockWorker({ unchanged: false });

    const result = await runRunnerCli(['--module', 'NCDS', '--year', '2569', '--dry-run'], {
      WORKER_URL: worker.url,
      SYNC_RUNNER_TOKEN: 'synthetic-dry-run-token',
    });

    expect(result.status).toBe(0);
    expect(worker.paths()).toEqual(['/api/sync/fetch-raw', '/api/sync/touch']);
  });

  it('aborts the staged run and exits with an error when a chunk fails', async () => {
    const worker = await startMockWorker({ failChunk: true });

    const result = await runForce(worker.url, [
      '--module',
      'NCDS',
      '--year',
      '2569',
      '--max-retries',
      '1',
    ]);

    expect(result.status).toBe(1);
    expect(worker.paths()).toEqual([
      '/api/sync/fetch-raw',
      '/api/sync/stage',
      '/api/sync/chunk',
      '/api/sync/abort',
    ]);
  });

  it('documents --force in --help', async () => {
    const result = await runRunnerCli(['--help'], {});

    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/--force\s+Forced Re-Resolve/);
  });
});

describe('th-sync-runner.mjs and a refused file (#165, #185)', () => {
  const syntheticWorkbook = buildSyntheticWorkbookBuffer([
    ['รายงาน NCDs'],
    [''],
    ['คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล'],
    ['นาง', 'ทดสอบ หนึ่ง', 'บ้านกลาง'],
  ]);

  const REFUSALS = {
    acceptFewerRows: { code: 'ROWS_DROPPED', message: 'ไฟล์จากต้นทางมีเพียง 1 แถว' },
    acceptMissingColumns: { code: 'COLUMNS_MISSING', message: 'ไม่มีคอลัมน์ “ตำบล”' },
  };

  /** Mock Worker that refuses the file unless the operator accepted it. */
  async function startRefusingWorker(option: keyof typeof REFUSALS = 'acceptFewerRows') {
    const calls: Array<{ path: string; json: Record<string, unknown> }> = [];
    const url = await startMockServer((req, body, res) => {
      const path = req.url ?? '/';
      const json = JSON.parse(body) as Record<string, unknown>;
      calls.push({ path, json });
      if (path === '/api/sync/fetch-raw') {
        res.writeHead(200, { 'X-CF-Colo': 'BKK' });
        res.end(syntheticWorkbook);
        return;
      }
      const isRefused = path === '/api/sync/stage' && json[option] !== true;
      const replies: Record<string, unknown> = {
        '/api/sync/touch': { matched: false, skipped: false },
        '/api/sync/stage': { runId: 'run-short', status: 'staged' },
        '/api/sync/chunk': { runId: 'run-short', inserted: 1, receivedRows: 1 },
        '/api/sync/commit': { runId: 'run-short', rowCount: 1, updatedAt: '24/12/2569 09:00' },
      };
      res.writeHead(isRefused ? 409 : 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(isRefused ? { error: REFUSALS[option] } : replies[path]));
    });
    return { url, calls };
  }

  const run = (url: string, args: string[]) =>
    runRunnerCli(
      ['--year', '2570', '--retry-delay-ms', '0', '--inter-module-delay-ms', '0', ...args],
      { WORKER_URL: url, SYNC_RUNNER_TOKEN: 'synthetic-short-file-token' },
    );

  it('fails the module when the Worker refuses a short file, so the timer tries again', async () => {
    const worker = await startRefusingWorker();
    const result = await run(worker.url, ['--module', 'NCDS']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('ไฟล์จากต้นทางมีเพียง 1 แถว');
    expect(worker.calls.filter((c) => c.path === '/api/sync/fetch-raw')).toHaveLength(2);
    expect(worker.calls.some((c) => c.path === '/api/sync/chunk')).toBe(false);
  });

  it('commits the short file with the option', async () => {
    const worker = await startRefusingWorker();
    const result = await run(worker.url, ['--module', 'NCDS', '--accept-fewer-rows']);
    expect(result.status).toBe(0);
    expect(worker.calls.at(-1)?.path).toBe('/api/sync/commit');
  });

  it('needs an explicit module, before any network request', async () => {
    const worker = await startRefusingWorker();
    const result = await run(worker.url, ['--module', 'ALL', '--accept-fewer-rows']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('--accept-fewer-rows requires an explicit --module');
    expect(worker.calls).toHaveLength(0);
  });

  it.each([
    ['acceptFewerRows', '--accept-fewer-rows', 'number of rows'],
    ['acceptMissingColumns', '--accept-missing-columns', 'these columns'],
  ] as const)('ends with what to check when %s is needed', async (option, flag, check) => {
    const worker = await startRefusingWorker(option);
    const result = await run(worker.url, ['--module', 'NCDS']);
    expect(result.status).toBe(1);
    const lastLine = result.stderr.trim().split('\n').at(-1);
    expect(lastLine).toContain('[NCDS]');
    expect(lastLine).toContain('3-doctor system');
    expect(lastLine).toContain(check);
    expect(lastLine).toContain(`--module NCDS --year 2570 ${flag}`);
  });

  it('still ends with what to check when the next attempt fails for another reason', async () => {
    let attempts = 0;
    const url = await startMockServer((req, _body, res) => {
      if (req.url === '/api/sync/fetch-raw' && ++attempts === 1) {
        res.writeHead(200, { 'X-CF-Colo': 'BKK' });
        res.end(syntheticWorkbook);
        return;
      }
      const [status, json] =
        req.url === '/api/sync/touch'
          ? [200, { matched: false, skipped: false }]
          : req.url === '/api/sync/stage'
            ? [409, { error: REFUSALS.acceptMissingColumns }]
            : [502, { error: { code: 'UPSTREAM_LOGIN_FAILED', message: 'down' } }];
      res.writeHead(status as number, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(json));
    });
    const result = await run(url, ['--module', 'NCDS']);
    expect(attempts).toBe(2);
    expect(result.stderr.trim().split('\n').at(-1)).toContain('--accept-missing-columns');
  });

  it('keeps an option already given in the command, for a file that lost rows and columns', async () => {
    const worker = await startRefusingWorker('acceptMissingColumns');
    const result = await run(worker.url, ['--module', 'NCDS', '--accept-fewer-rows']);
    expect(result.stderr.trim().split('\n').at(-1)).toContain(
      '--module NCDS --year 2570 --accept-fewer-rows --accept-missing-columns',
    );
  });

  it('commits a file that lost a computed column with the option', async () => {
    const worker = await startRefusingWorker('acceptMissingColumns');
    const result = await run(worker.url, ['--module', 'NCDS', '--accept-missing-columns']);
    expect(result.status).toBe(0);
    expect(worker.calls.at(-1)?.path).toBe('/api/sync/commit');
  });

  it.each([[], ['--module', 'ALL'], ['--module', 'ELDERLY'], ['--module', 'PERSONAL']])(
    'accepts missing columns for one named dataset only, not for "%s %s"',
    async (...moduleArgs) => {
      const worker = await startRefusingWorker('acceptMissingColumns');
      const result = await run(worker.url, [...moduleArgs, '--accept-missing-columns']);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(
        '--accept-missing-columns requires an explicit --module (one of NCDS, CARB, ELDERLY_WAIT, ELDERLY_OK)',
      );
      expect(worker.calls).toHaveLength(0);
    },
  );
});
