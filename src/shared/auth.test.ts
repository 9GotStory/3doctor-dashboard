import { describe, expect, it } from 'vitest';
import {
  computeUserScope,
  computeUserUnitScope,
  hasRole,
  isDistrictRole,
  masksReportNames,
  NO_TAMBON_SENTINEL,
  NO_UNIT_SENTINEL,
  normalizeEmail,
  parseUnitCodes,
  ROLE_RANK,
  ROLES,
} from './auth';

describe('ROLES and ROLE_RANK', () => {
  it('freezes ROLES and ROLE_RANK with expected four-tier hierarchy', () => {
    expect(Object.isFrozen(ROLES)).toBe(true);
    expect(Object.isFrozen(ROLE_RANK)).toBe(true);
    expect(ROLES).toEqual({
      SUPER_ADMIN: 'SUPER_ADMIN',
      ADMIN: 'ADMIN',
      UNIT_ADMIN: 'UNIT_ADMIN',
      STAFF: 'STAFF',
    });
    expect(ROLE_RANK).toEqual({
      STAFF: 1,
      UNIT_ADMIN: 2,
      ADMIN: 3,
      SUPER_ADMIN: 4,
    });
  });
});

describe('hasRole and isDistrictRole', () => {
  const superAdmin = { role: ROLES.SUPER_ADMIN };
  const admin = { role: ROLES.ADMIN };
  const unitAdmin = { role: ROLES.UNIT_ADMIN };
  const staff = { role: ROLES.STAFF };

  it('allows equal and higher roles', () => {
    expect(hasRole(staff, ROLES.STAFF)).toBe(true);
    expect(hasRole(unitAdmin, ROLES.UNIT_ADMIN)).toBe(true);
    expect(hasRole(admin, ROLES.ADMIN)).toBe(true);
    expect(hasRole(superAdmin, ROLES.SUPER_ADMIN)).toBe(true);
    expect(hasRole(unitAdmin, ROLES.STAFF)).toBe(true);
    expect(hasRole(admin, ROLES.STAFF)).toBe(true);
    expect(hasRole(admin, ROLES.UNIT_ADMIN)).toBe(true);
    expect(hasRole(superAdmin, ROLES.STAFF)).toBe(true);
    expect(hasRole(superAdmin, ROLES.UNIT_ADMIN)).toBe(true);
    expect(hasRole(superAdmin, ROLES.ADMIN)).toBe(true);
    expect(isDistrictRole(superAdmin)).toBe(true);
    expect(isDistrictRole(admin)).toBe(true);
  });

  it('rejects lower roles', () => {
    expect(hasRole(staff, ROLES.UNIT_ADMIN)).toBe(false);
    expect(hasRole(staff, ROLES.ADMIN)).toBe(false);
    expect(hasRole(staff, ROLES.SUPER_ADMIN)).toBe(false);
    expect(hasRole(unitAdmin, ROLES.ADMIN)).toBe(false);
    expect(hasRole(unitAdmin, ROLES.SUPER_ADMIN)).toBe(false);
    expect(hasRole(admin, ROLES.SUPER_ADMIN)).toBe(false);
    expect(isDistrictRole(unitAdmin)).toBe(false);
    expect(isDistrictRole(staff)).toBe(false);
  });

  it('fails closed on null, missing, or unknown roles', () => {
    expect(hasRole(null, ROLES.STAFF)).toBe(false);
    expect(hasRole(undefined, ROLES.STAFF)).toBe(false);
    expect(hasRole({}, ROLES.STAFF)).toBe(false);
    expect(hasRole({ role: 'UNKNOWN' }, ROLES.STAFF)).toBe(false);
    expect(hasRole(staff, 'UNKNOWN' as never)).toBe(false);
    expect(hasRole({ role: '__proto__' }, ROLES.STAFF)).toBe(false);
  });
});

describe('masksReportNames (ADR-0019)', () => {
  it('gives every known role the names within its scope', () => {
    for (const role of Object.values(ROLES)) {
      expect(masksReportNames({ role })).toBe(false);
    }
  });

  it('masks for a missing user and for an unknown role', () => {
    for (const user of [null, undefined, {}, { role: null }, { role: 'VOLUNTEER' }]) {
      expect(masksReportNames(user)).toBe(true);
    }
  });
});

describe('normalizeEmail', () => {
  it('lowercases and trims standard emails', () => {
    expect(normalizeEmail('  User@Example.com  ')).toBe('user@example.com');
    expect(normalizeEmail('User@HSS.moph.go.th')).toBe('user@hss.moph.go.th');
  });

  it('strips Gmail +tag and normalizes googlemail.com to gmail.com while preserving dots', () => {
    expect(normalizeEmail('user+vip@gmail.com')).toBe('user@gmail.com');
    expect(normalizeEmail('User+Tag@Gmail.com')).toBe('user@gmail.com');
    expect(normalizeEmail('user@googlemail.com')).toBe('user@gmail.com');
    expect(normalizeEmail('user+news@googlemail.com')).toBe('user@gmail.com');
    expect(normalizeEmail('user.name@gmail.com')).toBe('user.name@gmail.com');
    expect(normalizeEmail('  User.Name+Tag@Googlemail.com  ')).toBe('user.name@gmail.com');
  });

  it('preserves +tag on non-Gmail domains', () => {
    expect(normalizeEmail('user+vip@yahoo.com')).toBe('user+vip@yahoo.com');
  });

  it('handles empty, null, undefined, and non-email inputs safely', () => {
    expect(normalizeEmail('')).toBe('');
    expect(normalizeEmail('   ')).toBe('');
    expect(normalizeEmail(null)).toBe('');
    expect(normalizeEmail(undefined)).toBe('');
    expect(normalizeEmail(12345 as unknown as string)).toBe('');
    expect(normalizeEmail('not-an-email')).toBe('not-an-email');
  });
});

describe('computeUserScope', () => {
  it('returns empty array (unrestricted) for SUPER_ADMIN and ADMIN', () => {
    expect(computeUserScope({ role: ROLES.SUPER_ADMIN, tambon: '' })).toEqual([]);
    expect(computeUserScope({ role: ROLES.SUPER_ADMIN, tambon: 'บ้านกลาง' })).toEqual([]);
    expect(computeUserScope({ role: ROLES.ADMIN, tambon: '' })).toEqual([]);
    expect(computeUserScope({ role: ROLES.ADMIN, tambon: 'บ้านกลาง' })).toEqual([]);
  });

  it('splits and trims single and multi-tambon strings for non-admin users', () => {
    expect(computeUserScope({ role: ROLES.UNIT_ADMIN, tambon: 'บ้านกลาง' })).toEqual(['บ้านกลาง']);
    expect(computeUserScope({ role: ROLES.STAFF, tambon: ' บ้านกลาง , บ้านหนุน , ' })).toEqual([
      'บ้านกลาง',
      'บ้านหนุน',
    ]);
  });

  it('fails closed with [__NO_TAMBON__] for null or missing/empty tambon', () => {
    expect(computeUserScope(null)).toEqual([NO_TAMBON_SENTINEL]);
    expect(computeUserScope(undefined)).toEqual([NO_TAMBON_SENTINEL]);
    expect(computeUserScope({ role: ROLES.STAFF, tambon: '' })).toEqual([NO_TAMBON_SENTINEL]);
    expect(computeUserScope({ role: ROLES.UNIT_ADMIN, tambon: '   ' })).toEqual([
      NO_TAMBON_SENTINEL,
    ]);
    expect(computeUserScope({ role: ROLES.STAFF, tambon: ' , , ' })).toEqual([NO_TAMBON_SENTINEL]);
    expect(computeUserScope({ role: ROLES.STAFF })).toEqual([NO_TAMBON_SENTINEL]);
    expect(computeUserScope({ role: 'UNKNOWN', tambon: 'บ้านกลาง' })).toEqual([NO_TAMBON_SENTINEL]);
  });
});

describe('parseUnitCodes & computeUserUnitScope (ADR-0009)', () => {
  it('parses, trims, and deduplicates comma-separated unit codes', () => {
    expect(parseUnitCodes(' 6414 , 6415, 6414 , ')).toEqual(['6414', '6415']);
    expect(parseUnitCodes('')).toEqual([]);
    expect(parseUnitCodes(null)).toEqual([]);
  });

  it('returns unrestricted [] for district roles and fails closed [__NO_UNIT__] when unset', () => {
    expect(computeUserUnitScope({ role: ROLES.SUPER_ADMIN, unitCode: '' })).toEqual([]);
    expect(computeUserUnitScope({ role: ROLES.ADMIN, unitCode: '' })).toEqual([]);
    expect(computeUserUnitScope({ role: ROLES.UNIT_ADMIN, unitCode: '6415' })).toEqual(['6415']);
    expect(computeUserUnitScope({ role: ROLES.STAFF, unitCode: '6414, 6415' })).toEqual([
      '6414',
      '6415',
    ]);
    expect(computeUserUnitScope({ role: ROLES.STAFF, unitCode: '' })).toEqual([NO_UNIT_SENTINEL]);
    expect(computeUserUnitScope({ role: ROLES.UNIT_ADMIN })).toEqual([NO_UNIT_SENTINEL]);
    expect(computeUserUnitScope(null)).toEqual([NO_UNIT_SENTINEL]);
  });
});
