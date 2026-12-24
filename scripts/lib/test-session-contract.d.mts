export type TestSessionEnv = 'local' | 'staging';
export type TestSessionRole = 'STAFF' | 'UNIT_ADMIN' | 'ADMIN' | 'SUPER_ADMIN';

export interface TestSessionCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'Lax';
}

export const TEST_ACCOUNT_BY_ROLE: Readonly<Record<TestSessionRole, string>>;

/** Selects one `{ code, tambon }` row per tambon covered by each active unit, in code order. */
export const UNIT_LOOKUP_SQL: string;

export function resolveUnits(
  requested: string | undefined,
  rows: Array<{ code: string; tambon: string }>,
): { units: string[]; tambons: string[] };

export function createSessionToken(): Promise<{ rawToken: string; tokenHash: string }>;

export function buildCreateStatements(input: {
  role: TestSessionRole;
  units: string[];
  tambons: string[];
  tokenHash: string;
}): string[];

export function buildRevokeStatements(): string[];

export function buildStorageState(input: {
  env: TestSessionEnv;
  hosts: string[];
  rawToken: string;
  nowMs: number;
}): { cookies: TestSessionCookie[]; origins: never[] };
