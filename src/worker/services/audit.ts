import { maskPII } from '@shared/index';

const ICT_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface AuditLogInput {
  email?: string;
  scope?: string;
  action: string;
  details?: string;
  now?: Date;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Formats a timestamp in fixed UTC+7 (`Asia/Bangkok`) as `YYYY-MM-DD HH:mm:ss`
 * matching legacy `AUDIT_LOG` and `scripts/seed.sql` conventions.
 */
export function formatTimestampIct(now: Date = new Date()): string {
  const bangkok = new Date(now.getTime() + ICT_OFFSET_MS);
  const year = bangkok.getUTCFullYear();
  const month = pad2(bangkok.getUTCMonth() + 1);
  const day = pad2(bangkok.getUTCDate());
  const hours = pad2(bangkok.getUTCHours());
  const minutes = pad2(bangkok.getUTCMinutes());
  const seconds = pad2(bangkok.getUTCSeconds());
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

/**
 * Failure-tolerant append-only audit log writer.
 * Applies `maskPII()` defense-in-depth to `details` before persisting to D1.
 */
export async function appendAudit(db: D1Database, input: AuditLogInput): Promise<void> {
  const timestampIct = formatTimestampIct(input.now ?? new Date());
  const email = (input.email ?? '').trim();
  const scope = (input.scope ?? '').trim();
  const action = input.action.trim();
  const safeDetails = maskPII(input.details ?? '');

  try {
    await db
      .prepare(
        'INSERT INTO audit_log (timestamp_ict, email, scope, action, details) VALUES (?, ?, ?, ?, ?)',
      )
      .bind(timestampIct, email, scope, action, safeDetails)
      .run();
  } catch {
    // Failure-tolerant per ADR-0002/GLOSSARY: audit write failure must never break auth flows.
  }
}
