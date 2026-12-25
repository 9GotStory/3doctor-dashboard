/**
 * Isomorphic RBAC, email normalization, and fail-closed Tambon Scoping helpers.
 *
 * Four-tier RBAC hierarchy (ADR-0008):
 * - `SUPER_ADMIN` (4): สสอ.สอง system admin & operator (Dashboard unmasked + /personal + /sync)
 * - `ADMIN`       (3): สสอ.สอง district staff user (Dashboard unmasked + /personal, no /sync)
 * - `UNIT_ADMIN`  (2): รพ.สต. unit head (Dashboard only, own service units, unmasked names there)
 * - `STAFF`       (1): รพ.สต. staff (same scope and names as `UNIT_ADMIN`; อสม. hold no account)
 */

export const ROLES = Object.freeze({
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  UNIT_ADMIN: 'UNIT_ADMIN',
  STAFF: 'STAFF',
} as const);

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ROLE_RANK: Readonly<Record<Role, number>> = Object.freeze({
  STAFF: 1,
  UNIT_ADMIN: 2,
  ADMIN: 3,
  SUPER_ADMIN: 4,
});

/** Fail-closed sentinel returned when a non-admin user has no assigned tambon(s). */
export const NO_TAMBON_SENTINEL = '__NO_TAMBON__' as const;

/** Fail-closed sentinel returned when a unit-scoped user has no active assigned unit(s). */
export const NO_UNIT_SENTINEL = '__NO_UNIT__' as const;

export interface RoleBearingUser {
  role?: string | null;
}

export interface ScopedUser extends RoleBearingUser {
  tambon?: string | null;
  unitCode?: string | null;
}

function isKnownRole(value: unknown): value is Role {
  return typeof value === 'string' && Object.hasOwn(ROLE_RANK, value);
}

/**
 * Returns true if `user.role` rank is greater than or equal to `minRole` rank.
 * Fails closed (`false`) on null, missing, or unknown roles.
 */
export function hasRole(user: RoleBearingUser | null | undefined, minRole: Role): boolean {
  if (!user || !isKnownRole(user.role) || !isKnownRole(minRole)) {
    return false;
  }
  return ROLE_RANK[user.role] >= ROLE_RANK[minRole];
}

/**
 * Normalizes an email address:
 * - trims whitespace and lowercases
 * - for Gmail (`gmail.com` / `googlemail.com`): strips `+tag` aliases and maps
 *   `googlemail.com` -> `gmail.com`, while preserving dots in the local part
 * - for non-Gmail domains: trims and lowercases only
 */
export function normalizeEmail(email: unknown): string {
  if (!email || typeof email !== 'string') return '';
  let normalized = email.trim().toLowerCase();
  if (!normalized) return '';
  const gmailMatch = normalized.match(/^([^+@]+)(\+[^@]*)?@(gmail\.com|googlemail\.com)$/);
  if (gmailMatch?.[1]) {
    normalized = `${gmailMatch[1]}@gmail.com`;
  }
  return normalized;
}

/**
 * Returns true if the user holds a district-level role (`SUPER_ADMIN` or `ADMIN`).
 * District-level roles receive unrestricted Tambon scope, unmasked Dashboard names,
 * and read-only access to `/personal`.
 */
export function isDistrictRole(user: RoleBearingUser | null | undefined): boolean {
  return hasRole(user, ROLES.ADMIN);
}

/**
 * Returns true if names must be masked for this user on the report pages. Every known role reads
 * the names inside its own scope (ADR-0019), so Service-Unit Scoping is what protects the rest.
 * Fails closed (`true`) on null, missing, or unknown roles.
 */
export function masksReportNames(user: RoleBearingUser | null | undefined): boolean {
  return !hasRole(user, ROLES.STAFF);
}

/**
 * Computes the list of tambon names visible to a user.
 * - `SUPER_ADMIN` / `ADMIN` -> `[]` (unrestricted district-wide access)
 * - `UNIT_ADMIN` / `STAFF` with non-empty comma-separated `tambon` -> trimmed tambon array
 * - null/undefined user or missing/empty `tambon` -> `['__NO_TAMBON__']` (fail-closed)
 */
export function computeUserScope(user: ScopedUser | null | undefined): string[] {
  if (!user || !isKnownRole(user.role)) return [NO_TAMBON_SENTINEL];
  if (hasRole(user, ROLES.ADMIN)) return [];

  if (typeof user.tambon === 'string') {
    const tambons = user.tambon
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    if (tambons.length > 0) return tambons;
  }

  return [NO_TAMBON_SENTINEL];
}

/**
 * Parses a comma-separated `users.unit_code` column into deduplicated trimmed unit codes.
 */
export function parseUnitCodes(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

/**
 * Computes the list of service unit codes assigned to a user (ADR-0009):
 * - `SUPER_ADMIN` / `ADMIN` -> `[]` (unrestricted district-wide access)
 * - `UNIT_ADMIN` / `STAFF` with non-empty `unitCode` -> parsed unit codes
 * - null/undefined/missing `unitCode` -> `[NO_UNIT_SENTINEL]` (fail-closed)
 */
export function computeUserUnitScope(user: ScopedUser | null | undefined): string[] {
  if (!user || !isKnownRole(user.role)) return [NO_UNIT_SENTINEL];
  if (hasRole(user, ROLES.ADMIN)) return [];
  const codes = parseUnitCodes(user.unitCode);
  return codes.length > 0 ? codes : [NO_UNIT_SENTINEL];
}
