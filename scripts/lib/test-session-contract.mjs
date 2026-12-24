/**
 * SQL and cookie format of a Test Session (ADR-0015, #54).
 *
 * Runtime-agnostic (Web Crypto only), so `scripts/test-session.mjs` and the Worker
 * contract test in `src/worker/middleware/` run exactly the same statements.
 */

const SESSION_TTL_SEC = 3600;

export const TEST_ACCOUNT_BY_ROLE = Object.freeze({
  STAFF: 'test-staff@offline.invalid',
  UNIT_ADMIN: 'test-unit-admin@offline.invalid',
  ADMIN: 'test-admin@offline.invalid',
  SUPER_ADMIN: 'test-super-admin@offline.invalid',
});

export const UNIT_LOOKUP_SQL = `SELECT code, tambon FROM units WHERE active = 1
UNION
SELECT v.unit_code, v.tambon FROM villages v
INNER JOIN units u ON u.code = v.unit_code AND u.active = 1
WHERE v.active = 1 AND v.tambon != ''
ORDER BY code, tambon`;

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function auditStatement({ email, scope, action, details }) {
  const values = [email, scope, action, details].map(sqlString).join(', ');
  return `INSERT INTO audit_log (timestamp_ict, email, scope, action, details) VALUES (strftime('%Y-%m-%d %H:%M:%S', 'now', '+7 hours'), ${values})`;
}

/**
 * Resolves `--unit` (default: first active unit) to active codes and the tambons they cover,
 * the way `/admin` fills `users.tambon`. `rows` come from `UNIT_LOOKUP_SQL`.
 */
export function resolveUnits(requested, rows) {
  const activeCodes = new Set(rows.map((r) => r.code));
  if (activeCodes.size === 0) {
    throw new Error('No active units in this database. For local, run pnpm db:prepare:local.');
  }
  const units =
    requested === undefined
      ? [...activeCodes].slice(0, 1)
      : [...new Set(requested.split(',').map((code) => code.trim()))];
  const unknown = units.filter((code) => !activeCodes.has(code));
  if (unknown.length > 0) {
    throw new Error(`--unit must name active units; not active: "${unknown.join(', ')}".`);
  }
  const covered = rows.filter((r) => units.includes(r.code) && r.tambon).map((r) => r.tambon);
  return { units, tambons: [...new Set(covered)].sort() };
}

export async function createSessionToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const rawToken = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawToken));
  const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
  return { rawToken, tokenHash };
}

export function buildCreateStatements({ role, units, tambons, tokenHash }) {
  const email = TEST_ACCOUNT_BY_ROLE[role];
  const unitCode = units.join(',');
  const user = [email, tambons.join(','), role, unitCode, 'Test Session account (ADR-0015)'];
  return [
    `DELETE FROM sessions WHERE user_email = ${sqlString(email)}`,
    `INSERT INTO users (email, tambon, role, unit_code, notes, active) VALUES (${user.map(sqlString).join(', ')}, 1) ON CONFLICT(email) DO UPDATE SET tambon = excluded.tambon, role = excluded.role, unit_code = excluded.unit_code, notes = excluded.notes, active = 1, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`,
    `INSERT INTO sessions (token_hash, user_email, expires_at) VALUES (${sqlString(tokenHash)}, ${sqlString(email)}, CAST(strftime('%s', 'now') AS INTEGER) + ${SESSION_TTL_SEC})`,
    auditStatement({
      email,
      scope: unitCode || 'ALL',
      action: 'TEST_SESSION_CREATE',
      details: `role=${role}`,
    }),
  ];
}

export function buildRevokeStatements() {
  const accounts = Object.values(TEST_ACCOUNT_BY_ROLE);
  const emails = accounts.map(sqlString).join(', ');
  return [
    `DELETE FROM sessions WHERE user_email IN (${emails})`,
    `UPDATE users SET active = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE email IN (${emails})`,
    auditStatement({
      email: '',
      scope: 'ALL',
      action: 'TEST_SESSION_REVOKE',
      details: `accounts=${accounts.join(',')}`,
    }),
  ];
}

export function buildStorageState({ env, hosts, rawToken, nowMs }) {
  // Mirrors getSessionCookieConfig(): `__Host-` + Secure everywhere except local HTTP
  const secure = env !== 'local';
  return {
    cookies: hosts.map((domain) => ({
      name: secure ? '__Host-3doctor_session' : '3doctor_session',
      value: rawToken,
      domain,
      path: '/',
      expires: Math.floor(nowMs / 1000) + SESSION_TTL_SEC,
      httpOnly: true,
      secure,
      sameSite: 'Lax',
    })),
    origins: [],
  };
}
