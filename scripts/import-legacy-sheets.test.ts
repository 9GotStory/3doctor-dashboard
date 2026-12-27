// @vitest-environment node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import { afterEach, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const importerScript = path.join(repoRoot, 'scripts', 'import-legacy-sheets.mjs');

const tempDirs: string[] = [];
const activeServers: http.Server[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
  while (activeServers.length > 0) {
    const server = activeServers.pop();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
});

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '3doctor-import-test-'));
  tempDirs.push(dir);
  return dir;
}

function writeWorkbook(filePath: string, sheets: Record<string, unknown[][]>): void {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  fs.writeFileSync(filePath, buf);
}

function runImporterSync(args: string[]) {
  return spawnSync(process.execPath, [importerScript, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
}

function runImporterAsync(
  args: string[],
  envOverrides: Record<string, string>,
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [importerScript, ...args], {
      cwd: repoRoot,
      env: { ...process.env, WORKER_URL: '', SYNC_RUNNER_TOKEN: '', ...envOverrides },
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

describe('import-legacy-sheets.mjs', () => {
  it('parses a multi-sheet Google Sheets workbook (USERS, UNITS, 2569 baseline) into D1 SQL and strips เลขบัตรประชาชน', () => {
    const dir = createTempDir();
    const workbookPath = path.join(dir, 'legacy-export.xlsx');

    writeWorkbook(workbookPath, {
      USERS: [
        ['email', 'tambon', 'role', 'active', 'unit_code', 'notes'],
        ['User+news@googlemail.com', '', 'SUPER_ADMIN', 'TRUE', '00000', 'Synthetic admin'],
        ['staff@example.test', 'บ้านกลาง', 'STAFF', '1', '00588', 'Synthetic staff'],
      ],
      UNITS: [
        ['code', 'name', 'tambon', 'active'],
        ['00588', 'รพ.สต.บ้านกลาง', 'บ้านกลาง', '1'],
      ],
      NCDS_DATA: [
        ['คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล'],
        ['นาง', 'ทดสอบ หนึ่ง', 'บ้านกลาง'],
      ],
      ELDERLY_WAIT: [
        ['ลำดับ', 'เลขบัตรประชาชน', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล'],
        [1, '1234567890123', 'นาย', 'ทดสอบ รอคัดกรอง', 'บ้านกลาง'],
      ],
      ELDERLY_OK: [
        [
          'ตำบล',
          'คำนำหน้า',
          'ชื่อ-นามสกุล',
          'วัน/เดือน/ปี(เกิด)',
          'สรุปผล',
          'ผู้คัดกรอง',
          'ผลการคัดกรอง_ด้านที่ 1',
          'ผลการคัดกรอง_ด้านที่ 2',
        ],
        ['บ้านกลาง', 'นาง', 'ทดสอบ คัดกรอง', '1950-05-10', 'ปกติ', 'ผู้คัดกรอง หนึ่ง', 'ปกติ', 'เสี่ยง'],
      ],
    });

    const result = runImporterSync(['--workbook', workbookPath, '--year', '2569', '--stdout']);
    expect(result.status).toBe(0);

    const sql = result.stdout;
    // Gmail +tag & googlemail.com normalized
    expect(sql).toContain("'user@gmail.com'");
    expect(sql).toContain("'staff@example.test'");
    // UNITS upserted
    expect(sql).toContain("INSERT INTO units (code, name, tambon, active) VALUES ('00588'");
    // Datasets + sync_meta + birth_year CE->BE (1950 + 543 = 2493)
    expect(sql).toContain('INSERT OR REPLACE INTO ncds_records');
    expect(sql).toContain('INSERT OR REPLACE INTO elderly_wait_records');
    expect(sql).toContain('INSERT OR REPLACE INTO elderly_ok_records');
    expect(sql).toContain("'2493'");
    expect(sql).toContain('INSERT INTO sync_meta');

    // PDPA Data Minimization: เลขบัตรประชาชน and the 13-digit ID must NEVER appear in generated SQL
    expect(sql).not.toContain('เลขบัตรประชาชน');
    expect(sql).not.toContain('1234567890123');
  });

  it('writes the title lines, the headers and the source row that a content hash covers (#182, #183)', () => {
    const workbookPath = path.join(createTempDir(), 'elderly-ok.xlsx');
    const birthDate = { t: 'n', v: 18232, z: 'dd/mm/yyyy' }; // 30 November 1949
    writeWorkbook(workbookPath, {
      Sheet1: [
        ['รายงานผลการคัดกรองผู้สูงอายุ 9 ด้าน'],
        ['อำเภอสอง จังหวัดแพร่'],
        ['ลำดับ', 'ชื่อ-นามสกุล', 'วัน/เดือน/ปี(เกิด)', 'หมู่ที่', 'ตำบล', 'ผลการคัดกรอง'],
        ['', '', '', '', '', 'ด้านที่ 1'],
        [1, 'ทดสอบ คัดกรอง', birthDate, 3, 'บ้านกลาง', 'ปกติ'],
      ],
    });

    const result = spawnSync(
      process.execPath,
      [importerScript, '--elderly-ok', workbookPath, '--year', '2569', '--stdout'],
      { cwd: repoRoot, encoding: 'utf8', env: { ...process.env, TZ: 'Asia/Bangkok' } },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      '\'{"ลำดับ":1,"ชื่อ-นามสกุล":"ทดสอบ คัดกรอง","วัน/เดือน/ปี(เกิด)":"1949-11-30T00:00:00.000Z","หมู่ที่":3,"ตำบล":"บ้านกลาง","ผลการคัดกรอง_ด้านที่ 1":"ปกติ"}\'',
    );
    expect(result.stdout).toContain(
      '\'["รายงานผลการคัดกรองผู้สูงอายุ 9 ด้าน","อำเภอสอง จังหวัดแพร่"]\', \'["ลำดับ","ชื่อ-นามสกุล","วัน/เดือน/ปี(เกิด)","หมู่ที่","ตำบล","ผลการคัดกรอง_ด้านที่ 1"]\'',
    );
  });

  it('cuts a full national ID of a source file and records how many it cut (#184)', () => {
    const workbookPath = path.join(createTempDir(), 'elderly-wait.xlsx');
    writeWorkbook(workbookPath, {
      Sheet1: [
        ['รายงานผู้สูงอายุรอคัดกรอง'],
        ['อำเภอสอง จังหวัดแพร่'],
        ['ลำดับ', 'เลขบัตรประชาชน', 'ชื่อ-นามสกุล', 'ตำบล'],
        [1, '1234567890123', 'ทดสอบ รอคัดกรอง', 'บ้านกลาง'],
      ],
    });

    const result = runImporterSync(['--elderly-wait', workbookPath, '--year', '2569', '--stdout']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('"เลขบัตรประชาชน":"12345678XXXXX"');
    expect(result.stdout).not.toContain('1234567890123');
    expect(result.stdout).toMatch(/headers_json, cut_id_count\) VALUES \(.*, 1\);/);
  });

  it('cuts a full national ID in another column of a Google Sheets export (#184)', () => {
    const workbookPath = path.join(createTempDir(), 'ncds.xlsx');
    writeWorkbook(workbookPath, {
      Sheet1: [
        ['ลำดับ', 'ชื่อ-นามสกุล', 'ตำบล', 'หมายเหตุ', 'เลขบัตรประชาชน'],
        [1, 'ทดสอบ หนึ่ง', 'บ้านกลาง', 'เลข 1234567890123', '1111111111111'],
      ],
    });

    const result = runImporterSync([
      '--ncds',
      workbookPath,
      '--format',
      'sheets',
      '--year',
      '2569',
      '--stdout',
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('"หมายเหตุ":"เลข 12345678XXXXX"');
    expect(result.stdout).not.toMatch(/\d{13}/);
    expect(result.stdout).not.toContain('เลขบัตรประชาชน');
    expect(result.stdout).toMatch(/headers_json, cut_id_count\) VALUES \(.*, 1\);/);
  });

  it('supports authenticated chunked API ingest (--mode api) with source=import and strips เลขบัตรประชาชน', async () => {
    const dir = createTempDir();
    const waitCsvPath = path.join(dir, 'ELDERLY_WAIT.csv');
    fs.writeFileSync(
      waitCsvPath,
      [
        'ลำดับ,เลขบัตรประชาชน,คำนำหน้า,ชื่อ-นามสกุล,ตำบล',
        '1,1234567890123,นาย,ทดสอบ หนึ่ง,บ้านกลาง',
        '2,9876543210987,นาง,ทดสอบ สอง,บ้านหนุน',
      ].join('\n'),
      'utf8',
    );

    const calls: Array<{ path: string; body: Record<string, unknown> }> = [];
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
        calls.push({ path: req.url ?? '/', body });
        if (req.url === '/api/sync/touch') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ matched: false, skipped: false }));
          return;
        }
        if (req.url === '/api/sync/stage') {
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ runId: 'import-run-1', status: 'staged' }));
          return;
        }
        if (req.url === '/api/sync/chunk') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ runId: 'import-run-1', inserted: 2, receivedRows: 2 }));
          return;
        }
        if (req.url === '/api/sync/commit') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ runId: 'import-run-1', rowCount: 2 }));
          return;
        }
        res.writeHead(404).end();
      });
    });
    activeServers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Server failed');

    const result = await runImporterAsync(
      ['--mode', 'api', '--elderly-wait', waitCsvPath, '--year', '2569'],
      {
        WORKER_URL: `http://127.0.0.1:${addr.port}`,
        SYNC_RUNNER_TOKEN: 'synthetic-import-token',
      },
    );

    expect(result.status).toBe(0);
    expect(calls.map((c) => c.path)).toEqual([
      '/api/sync/touch',
      '/api/sync/stage',
      '/api/sync/chunk',
      '/api/sync/commit',
    ]);
    expect(calls[1]?.body.source).toBe('import');
    expect(calls[1]?.body.headers).toEqual(['ลำดับ', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล']);
    expect(JSON.stringify(calls[2]?.body)).not.toContain('เลขบัตรประชาชน');
    expect(JSON.stringify(calls[2]?.body)).not.toContain('1234567890123');

    // Full workbook with USERS/UNITS tabs in --mode api skips USERS/UNITS and ingests datasets
    const fullWorkbookPath = path.join(dir, 'full-api-export.xlsx');
    writeWorkbook(fullWorkbookPath, {
      USERS: [
        ['email', 'tambon', 'role', 'active'],
        ['staff@example.test', 'บ้านกลาง', 'STAFF', '1'],
      ],
      UNITS: [
        ['code', 'name', 'tambon', 'active'],
        ['00588', 'รพ.สต.บ้านกลาง', 'บ้านกลาง', '1'],
      ],
      NCDS_DATA: [
        ['คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล'],
        ['นาง', 'ทดสอบ หนึ่ง', 'บ้านกลาง'],
      ],
    });
    const wbApiRes = await runImporterAsync(
      ['--mode', 'api', '--workbook', fullWorkbookPath, '--year', '2569'],
      {
        WORKER_URL: `http://127.0.0.1:${addr.port}`,
        SYNC_RUNNER_TOKEN: 'synthetic-import-token',
      },
    );
    expect(wbApiRes.status).toBe(0);
    expect(wbApiRes.stderr).toContain('Skipping USERS/UNITS');
  });

  it('refuses --execute-remote without --confirm-remote and rejects invalid roles', () => {
    const dir = createTempDir();
    const usersCsv = path.join(dir, 'USERS.csv');
    fs.writeFileSync(
      usersCsv,
      'email,tambon,role,active\nstaff@example.test,บ้านกลาง,STAFF,1\n',
      'utf8',
    );

    const unconfirmedRemote = runImporterSync(['--users', usersCsv, '--execute-remote']);
    expect(unconfirmedRemote.status).toBe(1);
    expect(unconfirmedRemote.stderr).toContain('--confirm-remote');

    const missingRemoteDb = runImporterSync([
      '--users',
      usersCsv,
      '--execute-remote',
      '--confirm-remote',
    ]);
    expect(missingRemoteDb.status).toBe(1);
    expect(missingRemoteDb.stderr).toContain('explicit non-local --db');

    const bothTargets = runImporterSync([
      '--users',
      usersCsv,
      '--execute-local',
      '--execute-remote',
      '--confirm-remote',
      '--db',
      'prod-db',
    ]);
    expect(bothTargets.status).toBe(1);
    expect(bothTargets.stderr).toContain('Cannot specify both');

    const badRoleCsv = path.join(dir, 'BAD_USERS.csv');
    fs.writeFileSync(badRoleCsv, 'email,tambon,role\nstaff@example.test,บ้านกลาง,OWNER\n', 'utf8');
    const badRoleRes = runImporterSync(['--users', badRoleCsv, '--stdout']);
    expect(badRoleRes.status).toBe(1);
    expect(badRoleRes.stderr).toContain('Invalid role');
  });
});
