import { describe, expect, it } from 'vitest';
import { maskName, maskPII, maskRecordNames, NAME_HEADERS } from './pdpa';

describe('maskName', () => {
  it('keeps single-character words unchanged', () => {
    expect(maskName('A')).toBe('A');
    expect(maskName('ก')).toBe('ก');
  });

  it('masks length 2-3 words as first char + 1 star', () => {
    expect(maskName('สม')).toBe('ส*');
    expect(maskName('สมป')).toBe('ส*');
    expect(maskName('สม ')).toBe('ส*');
  });

  it('masks length 4-6 words as first 2 chars + 2 stars', () => {
    expect(maskName('ใจดี')).toBe('ใจ**');
    expect(maskName('สมชาย')).toBe('สม**');
    expect(maskName('สมหญิง')).toBe('สม**');
    expect(maskName('จันทร์')).toBe('จั**');
  });

  it('masks length 7+ words as first 3 chars + (len - 3) stars', () => {
    expect(maskName('นายสมชาย')).toBe('นาย*****');
    expect(maskName('สมชายดีใจ')).toBe('สมช******');
  });

  it('masks multi-word names independently and normalizes whitespace', () => {
    expect(maskName('สมชาย ใจดี')).toBe('สม** ใจ**');
    expect(maskName('นายสมชาย ใจดี')).toBe('นาย***** ใจ**');
    expect(maskName('  สมชาย   ใจดี  ')).toBe('สม** ใจ**');
  });

  it('handles empty, whitespace, null, and undefined safely', () => {
    expect(maskName('')).toBe('');
    expect(maskName('   ')).toBe('');
    expect(maskName(null)).toBe('');
    expect(maskName(undefined)).toBe('');
  });
});

describe('NAME_HEADERS and maskRecordNames', () => {
  it('contains the exact 4 whitelisted name headers', () => {
    expect(Array.from(NAME_HEADERS).sort()).toEqual(
      ['ชื่อ', 'ชื่อ-นามสกุล', 'ผู้คัดกรอง', 'อสม.รับผิดชอบ'].sort(),
    );
  });

  it('masks only exact whitelisted columns while keeping คำนำหน้า and ชื่อเล่น unmasked', () => {
    const raw = {
      คำนำหน้า: 'นาย',
      'ชื่อ-นามสกุล': 'สมชาย ใจดี',
      ชื่อ: 'สมหญิง',
      ผู้คัดกรอง: 'มานี มีดี',
      'อสม.รับผิดชอบ': 'ประเสริฐ ศรีสกุลทอง',
      ชื่อเล่น: 'ชาย',
      ตำบล: 'บ้านกลาง',
    };

    const masked = maskRecordNames(raw);
    expect(masked).toEqual({
      คำนำหน้า: 'นาย',
      'ชื่อ-นามสกุล': 'สม** ใจ**',
      ชื่อ: 'สม**',
      ผู้คัดกรอง: 'มา** มี**',
      'อสม.รับผิดชอบ': 'ประ***** ศรี*******',
      ชื่อเล่น: 'ชาย',
      ตำบล: 'บ้านกลาง',
    });
    // Does not mutate original object
    expect(raw['ชื่อ-นามสกุล']).toBe('สมชาย ใจดี');
  });

  it('leaves names unmasked when shouldMask is false (SUPER_ADMIN)', () => {
    const raw = {
      คำนำหน้า: 'นาง',
      'ชื่อ-นามสกุล': 'สมหญิง ใจดี',
      ผู้คัดกรอง: 'มานี มีดี',
    };

    const unmasked = maskRecordNames(raw, false);
    expect(unmasked).toEqual(raw);
    expect(unmasked).not.toBe(raw);
  });
});

describe('maskPII', () => {
  it('redacts 13-digit Thai IDs, dashed IDs, Thai mobile numbers, and sensitive JSON fields', () => {
    const sample = JSON.stringify({
      name: 'สมชาย ใจดี',
      fullName: 'Somchai Jaidee',
      idCard: '1234567890123',
      pid: '9876543210987',
      เลขบัตรประชาชน: '1111111111111',
      'ชื่อ-นามสกุล': 'มานี มีดี',
      phone: '0812345678',
      mobile: '0612345678',
      tel: '021234567',
    });

    const masked = maskPII(sample);
    expect(masked).not.toMatch(/\d{13}/);
    expect(masked).not.toContain('0812345678');
    expect(masked).not.toContain('0612345678');
    expect(masked).not.toContain('021234567');
    expect(masked).not.toContain('สมชาย');
    expect(masked).not.toContain('Somchai');
    expect(masked).not.toContain('มานี');
    expect(masked).toContain('[REDACTED]');
    expect(masked).toContain('"tel":"XXX"');
  });

  it.each([
    ['id=12345678XXXXX'],
    ['12345678xxxxx ซ้ำ'],
    ['cid12345678XXXXX'],
    ['"เลขบัตร":"12345678XXXXX"'],
    ['1-2345-678XX-XX-X'],
  ])('redacts the national ID as the source masks it, in %s', (text) => {
    expect(maskPII(text).replace(/-/g, '')).not.toContain('12345678');
  });

  it('redacts the masked national ID with spaces between its groups', () => {
    expect(maskPII('เลข 1 2345 678XX XX X')).not.toMatch(/\d/);
  });

  it('handles escaped quotes, dashed IDs, +66 mobile numbers, objects, and Errors', () => {
    const escaped = '{"name":"hello \\"world\\""}';
    const maskedEscaped = maskPII(escaped);
    expect(() => JSON.parse(maskedEscaped)).not.toThrow();
    expect(JSON.parse(maskedEscaped)).toEqual({ name: '[REDACTED]' });

    const dashed = 'เลข 1-2345-67890-12-3 เบอร์ +66812345678';
    const maskedDashed = maskPII(dashed);
    expect(maskedDashed).toBe('เลข X-XXXX-XXXXX-XX-X เบอร์ +66XXX');

    const maskedObj = maskPII({ pid: '1234567890123', tel: '0812345678' });
    expect(maskedObj).not.toContain('1234567890123');
    expect(maskedObj).not.toContain('0812345678');

    const maskedErr = maskPII(new Error('Failed for 1234567890123 phone 0812345678'));
    expect(maskedErr).toBe('Failed for XXXXXXXXXXXXX phone XXX');
    expect(maskPII(undefined)).toBe('');
  });
});
