import { env } from 'cloudflare:workers';
import {
  personalSyncDetailBatchResponseSchema,
  personalSyncListBatchResponseSchema,
  type PersonalSyncDetailBatchRequest,
} from '@shared/index';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { WorkerBindings } from '../types';

const RUNNER_TOKEN = 'synthetic-detail-refresh-token';
const DAY_MS = 86_400_000;
const START_MS = Date.UTC(2026, 11, 23, 13, 0, 0);

const testEnv: WorkerBindings = {
  ...env,
  LOGIN_PID: 'synthetic-pid',
  LOGIN_PASSWORD: 'synthetic-password',
  SYNC_RUNNER_TOKEN: RUNNER_TOKEN,
  PERSONAL_PII_KEY: '01'.repeat(32),
};

interface Person {
  id: string;
  status: string;
}

/** Synthetic 13-digit national ID, different for each person. */
const cidOf = (id: string) => `9${id.padStart(12, '0')}`;

const people = (...ids: string[]): Person[] => ids.map((id) => ({ id, status: 'รอดำเนินการ' }));

/** An upstream registry with a stable list order, a clock and a log of the details it served. */
class Registry {
  nowMs = START_MS;
  list: Person[] = [];
  broken = new Set<string>();
  wrongAnswers = new Map<string, string>();
  modalRequests: Array<{ id: string; cid: string }> = [];

  private readonly app = createApp({
    fetchFn: ((input: RequestInfo | URL) =>
      Promise.resolve(this.respond(new URL(String(input))))) as typeof fetch,
    now: () => this.nowMs,
  });

  private respond(url: URL): Response {
    if (url.pathname.endsWith('/main/login')) {
      return new Response('<input type="hidden" name="csrf_test_name" value="mock-csrf">', {
        headers: { 'Set-Cookie': '3doctor_ci4_session=mock-1; Path=/' },
      });
    }
    if (url.pathname.endsWith('/main/checkLogin')) {
      return Response.json(
        { status: true },
        { headers: { 'Set-Cookie': '3doctor_ci4_session=mock-2; Path=/' } },
      );
    }
    if (url.pathname.endsWith('/fetch_personal')) {
      const start = Number(url.searchParams.get('start'));
      const length = Number(url.searchParams.get('length'));
      return Response.json({
        draw: url.searchParams.get('draw'),
        recordsTotal: this.list.length,
        recordsFiltered: this.list.length,
        data: this.list
          .slice(start, start + length)
          .map(({ id, status }) => [
            '',
            'นาง',
            'ทด**',
            'สอ**',
            'บ้านกลาง',
            'สอง',
            'แพร่',
            `<button data-id="${id}" data-cid="${cidOf(id)}">รายละเอียด</button>`,
            `<span>${status}</span>`,
            '',
          ]),
      });
    }
    if (url.pathname.endsWith('/modalPersonal')) {
      const id = url.searchParams.get('id') ?? '';
      this.modalRequests.push({ id, cid: url.searchParams.get('cid') ?? '' });
      if (this.broken.has(id)) return new Response('Not Found', { status: 404 });
      return new Response(
        `<div id="formPersonal"><form id="myForm">
          <input type="hidden" name="no" value="${this.wrongAnswers.get(id) ?? id}">
          <input type="hidden" name="inputCid" value="${cidOf(id)}">
          <input type="text" name="hospcode" value="GA0000588">
          <input type="text" name="inputName" value="ทดสอบ">
          <input type="text" name="inputLastName" value="${id}">
        </form></div>`,
      );
    }
    return new Response('Unexpected URL', { status: 500 });
  }

  post(path: string, body: unknown) {
    return this.app.request(
      path,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${RUNNER_TOKEN}` },
        body: JSON.stringify(body),
      },
      testEnv,
    );
  }

  async syncList() {
    const res = await this.post('/api/sync/personal/sync-list-batch', {
      start: 0,
      length: 25,
      fullScan: true,
    });
    expect(res.status).toBe(200);
    return personalSyncListBatchResponseSchema.parse(await res.json()).scanId;
  }

  async detailBatch(body: Partial<PersonalSyncDetailBatchRequest>) {
    const res = await this.post('/api/sync/personal/sync-detail-batch', body);
    expect(res.status).toBe(200);
    return personalSyncDetailBatchResponseSchema.parse(await res.json());
  }

  /** One scheduled run: batches of 2 until `limit` people were requested. Returns who was. */
  async run(limit: number, options: Partial<PersonalSyncDetailBatchRequest> = {}) {
    const before = this.modalRequests.length;
    let start = 0;
    let attempted = 0;
    while (attempted < limit) {
      const res = await this.detailBatch({
        ...options,
        start,
        maxModals: Math.min(2, limit - attempted),
      });
      attempted += res.enrichedCount + res.failedCount;
      start = res.nextStart;
      if (!res.hasMore) break;
    }
    return this.modalRequests.slice(before).map((r) => r.id);
  }
}

describe('Personal Registry detail refresh order (#64)', () => {
  beforeEach(async () => {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM personal_records'),
      env.DB.prepare('DELETE FROM moph_upstream_session'),
      env.DB.prepare('DELETE FROM audit_log'),
    ]);
  });

  it('reaches everyone over repeated runs when there are more people than the limit', async () => {
    const registry = new Registry();
    registry.list = people('101', '102', '103', '104', '105', '106', '107');
    await registry.syncList();
    await registry.run(7);

    const refreshed: string[][] = [];
    for (let week = 1; week <= 3; week++) {
      registry.nowMs = START_MS + week * 7 * DAY_MS;
      await registry.syncList();
      refreshed.push(await registry.run(3, { refreshOlderThanDays: 6 }));
    }

    expect(refreshed.map((ids) => ids.length)).toEqual([3, 3, 3]);
    expect(new Set(refreshed.flat())).toEqual(
      new Set(['101', '102', '103', '104', '105', '106', '107']),
    );
  });

  it('fetches new and changed people before people whose details are only old', async () => {
    const registry = new Registry();
    registry.list = people('201', '202', '203');
    await registry.syncList();
    await registry.run(3);

    registry.nowMs = START_MS + 30 * DAY_MS;
    registry.list = [
      ...people('201', '202'),
      { id: '203', status: 'ดำเนินการแล้ว' },
      ...people('204'),
    ];
    await registry.syncList();

    expect(await registry.run(2, { refreshOlderThanDays: 13 })).toEqual(['203', '204']);
    expect(await registry.run(2, { refreshOlderThanDays: 13 })).toEqual(['201', '202']);
  });

  it('leaves out inactive people and people whose details are still fresh', async () => {
    const registry = new Registry();
    registry.list = people('301', '302', '303');
    await registry.syncList();
    await registry.run(2);

    registry.nowMs = START_MS + 5 * DAY_MS;
    registry.list = people('301', '302');
    await registry.syncList();

    expect(await registry.run(10, { refreshOlderThanDays: 13 })).toEqual([]);
  });

  it('asks once per run for a person who fails, continues with the rest and tries again next run', async () => {
    const registry = new Registry();
    registry.list = people('401', '402', '403', '404', '405');
    registry.broken = new Set(['401', '403']);
    await registry.syncList();

    expect(await registry.run(10)).toEqual(['401', '402', '403', '404', '405']);

    registry.broken.clear();
    expect(await registry.run(10)).toEqual(['401', '403']);
  });

  it('counts a person as failed when upstream answers with somebody else', async () => {
    const registry = new Registry();
    registry.list = people('501', '502', '503');
    registry.wrongAnswers.set('501', '999');
    await registry.syncList();

    expect(await registry.run(10)).toEqual(['501', '502', '503']);
  });

  it('fetches everybody once when a run forces a refresh, oldest first', async () => {
    const registry = new Registry();
    registry.list = people('601', '602', '603');
    await registry.syncList();
    await registry.run(1);
    registry.nowMs += DAY_MS;
    await registry.run(2);

    registry.nowMs += DAY_MS;
    const refreshBefore = new Date(registry.nowMs).toISOString();

    expect(await registry.run(10, { refreshBefore })).toEqual(['601', '602', '603']);
  });

  it('sends upstream the real national ID and keeps it out of D1 and the response', async () => {
    const registry = new Registry();
    registry.list = people('701');
    await registry.syncList();

    const res = await registry.post('/api/sync/personal/sync-detail-batch', {});

    expect(registry.modalRequests).toEqual([{ id: '701', cid: cidOf('701') }]);
    const stored = await env.DB.batch([
      env.DB.prepare('SELECT * FROM personal_records'),
      env.DB.prepare('SELECT * FROM audit_log'),
    ]);
    expect(stored[0]?.results).toHaveLength(1);
    expect(JSON.stringify([await res.json(), ...stored.map((r) => r.results)])).not.toContain(
      cidOf('701'),
    );
  });

  it('counts a stored national ID that cannot be decrypted as failed, without asking upstream', async () => {
    const registry = new Registry();
    registry.list = people('801', '802');
    await registry.syncList();
    await env.DB.prepare(
      "UPDATE personal_records SET cid_encrypted = 'v1:00:00' WHERE personal_id = '801'",
    ).run();

    const res = await registry.detailBatch({ maxModals: 5 });

    expect(res).toMatchObject({ enrichedCount: 1, failedCount: 1, nextStart: 1, hasMore: false });
    expect(registry.modalRequests.map((r) => r.id)).toEqual(['802']);
  });

  it('is complete for a snapshot once nobody waits for details (#118)', async () => {
    const registry = new Registry();
    registry.list = people('1', '2', '3', '4', '5');
    const snapshot = async (scanId: string, failedCount = 0) =>
      (await registry.post('/api/sync/personal/snapshot', { scanId, failedCount })).status;

    const first = await registry.syncList();
    await registry.run(2);
    expect(await snapshot(first)).toBe(409);
    registry.broken.add('5');
    await registry.run(10);
    expect(await snapshot(first)).toBe(409);
    expect(await snapshot(first, 1)).toBe(200);

    // The next week: 1 has left and 2 has changed. The others are seen again without a change
    registry.nowMs += 7 * DAY_MS;
    registry.broken.clear();
    registry.list = [{ id: '2', status: 'ดำเนินการแล้ว' }, ...people('3', '4', '5')];
    const second = await registry.syncList();
    expect(await snapshot(second)).toBe(409);
    // The limit leaves older details for another week, and nobody without any
    await registry.run(2, { refreshOlderThanDays: 1 });
    expect(await snapshot(first)).toBe(409);
    expect(await snapshot(second)).toBe(200);
  });
});
