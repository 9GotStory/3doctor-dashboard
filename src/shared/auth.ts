/**
 * Isomorphic RBAC, email normalization, and fail-closed Tambon Scoping helpers.
 *
 * Ported from legacy GAS `src/Config.gs` and `src/UserAuth.gs` with 100%
 * security invariant parity (ADR-0002 / ADR-0007).
 */

export const ROLES = Object.freeze({
  SUPER_ADMIN: 'SUPER_ADMIN',
  UNIT_ADMIN: 'UNIT_ADMIN',
  STAFF: 'STAFF',
} as const);

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ROLE_RANK: Readonly<Record<Role, number>> = Object.freeze({
  STAFF: 1,
  UNIT_ADMIN: 2,
  SUPER_ADMIN: 3,
});

/** Fail-closed sentinel returned when a non-admin user has no assigned tambon(s). */
export const NO_TAMBON_SENTINEL = '__NO_TAMBON__' as const;

export interface RoleBearingUser {
  role?: string | null;
}

export interface ScopedUser extends RoleBearingUser {
  tambon?: string | null;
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
 * Computes the list of tambon names visible to a user.
 * - `SUPER_ADMIN` -> `[]` (unrestricted district-wide access)
 * - `UNIT_ADMIN` / `STAFF` with non-empty comma-separated `tambon` -> trimmed tambon array
 * - null/undefined user or missing/empty `tambon` -> `['__NO_TAMBON__']` (fail-closed)
 */
export function computeUserScope(user: ScopedUser | null | undefined): string[] {
  if (!user || !isKnownRole(user.role)) return [NO_TAMBON_SENTINEL];
  if (user.role === ROLES.SUPER_ADMIN) return [];

  if (typeof user.tambon === 'string') {
    const tambons = user.tambon
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    if (tambons.length > 0) return tambons;
  }

  return [NO_TAMBON_SENTINEL];
}
