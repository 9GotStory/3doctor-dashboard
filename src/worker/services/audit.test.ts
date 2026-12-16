import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { appendAudit, formatTimestampIct } from './audit';

describe('Audit log service', () => {
  it('formats timestamps in fixed UTC+7 (Asia/Bangkok) including midnight date rollover', () => {
    // 2026-09-30T17:30:45Z + 7h = 2026-10-01 00:30:45 ICT
    const utc = new Date('2026-09-30T17:30:45Z');
    expect(formatTimestampIct(utc)).toBe('2026-10-01 00:30:45');
  });

  it('scrubs synthetic PII from details before persisting to D1 audit_log', async () => {
    await appendAudit(env.DB, {
      email: 'audit-user@example.test',
      scope: 'บ้านกลาง',
      action: 'TEST_AUDIT_PII',
      details: 'pid=1234567890123 phone=0812345678',
      now: new Date('2026-10-01T01:02:03Z'),
    });

    const row = await env.DB.prepare(
      "SELECT timestamp_ict, email, scope, action, details FROM audit_log WHERE action = 'TEST_AUDIT_PII' ORDER BY id DESC LIMIT 1",
    ).first<{
      timestamp_ict: string;
      email: string;
      scope: string;
      action: string;
      details: string;
    }>();

    expect(row).toEqual({
      timestamp_ict: '2026-10-01 08:02:03',
      email: 'audit-user@example.test',
      scope: 'บ้านกลาง',
      action: 'TEST_AUDIT_PII',
      details: 'pid=XXXXXXXXXXXXX phone=XXX',
    });
  });

  it('is failure-tolerant and never throws when D1 write fails', async () => {
    const brokenDb = {
      prepare: () => ({
        bind: () => ({
          run: async () => {
            throw new Error('simulated D1 outage');
          },
        }),
      }),
    } as unknown as D1Database;

    await expect(
      appendAudit(brokenDb, {
        email: 'audit-fail@example.test',
        action: 'TEST_FAIL_TOLERANT',
        details: 'ok',
      }),
    ).resolves.toBeUndefined();
  });
});
