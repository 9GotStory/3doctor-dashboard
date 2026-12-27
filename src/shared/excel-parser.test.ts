import * as XLSX from 'xlsx';
import { describe, expect, it, vi } from 'vitest';
import {
  canonicalJson,
  computeContentHash,
  formatBirthYear,
  parseExcelBuffer,
  parseWorksheetMatrix,
} from './excel-parser';

function buildSyntheticXlsx(rows: unknown[][]): Uint8Array {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

describe('formatBirthYear', () => {
  it('converts CE dates to BE and preserves already-BE years', () => {
    expect(formatBirthYear(new Date('1949-11-30T00:00:00.000Z'))).toBe('2492');
    expect(formatBirthYear(new Date('2492-11-30T00:00:00.000Z'))).toBe('2492');
    expect(formatBirthYear('1949-11-30T00:00:00.000Z')).toBe('2492');
    expect(formatBirthYear('2492-11-30')).toBe('2492');
    expect(formatBirthYear('30-11-2492')).toBe('2492');
    expect(formatBirthYear('30/11/1949')).toBe('2492');
    expect(formatBirthYear('30/11/2492')).toBe('2492');
    expect(formatBirthYear(1949)).toBe('2492');
    expect(formatBirthYear('2492')).toBe('2492');
  });

  it('handles empty, null, invalid dates, and non-date strings safely', () => {
    expect(formatBirthYear(null)).toBe('');
    expect(formatBirthYear(undefined)).toBe('');
    expect(formatBirthYear('')).toBe('');
    expect(formatBirthYear(new Date('invalid'))).toBe('');
    expect(formatBirthYear('abc')).toBe('abc');
  });
});

describe('canonicalJson and computeContentHash', () => {
  it('serializes objects deterministically regardless of key insertion order', () => {
    const a = { z: 1, a: { d: 4, c: 3 }, m: [2, { b: 'x', a: 'y' }], omit: undefined };
    const b = { m: [2, { a: 'y', b: 'x' }], a: { c: 3, d: 4 }, z: 1 };
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(canonicalJson(a)).toBe('{"a":{"c":3,"d":4},"m":[2,{"a":"y","b":"x"}],"z":1}');
    expect(canonicalJson(new Date('invalid'))).toBe('null');
  });

  it('computes deterministic 64-char lowercase SHA-256 hex digest', async () => {
    const h1 = await computeContentHash({ b: 2, a: 1 });
    const h2 = await computeContentHash({ a: 1, b: 2 });
    const h3 = await computeContentHash({ a: 1, b: 3 });

    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});

describe('parseExcelBuffer — headerRows: 1 (NCDS / CARB / ELDERLY_WAIT)', () => {
  it('parses NCDS workbook starting at row 3 header and row 4 data', async () => {
    const xlsx = buildSyntheticXlsx([
      ['รายงานการดำเนินงาน อสม.'],
      ['อำเภอสอง จังหวัดแพร่'],
      ['ลำดับ', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล', 'สถานะการคัดกรองตนเอง'],
      [1, 'นาง', 'ทดสอบ หนึ่ง', 'บ้านกลาง', 'ดำเนินการสำเร็จ'],
      [2, 'นาย', 'ทดสอบ สอง', ' บ้านหนุน ', 'ยังไม่ดำเนินการ'],
      ['', '', '', '', ''], // trailing blank row ignored
    ]);

    const parsed = await parseExcelBuffer(xlsx, 'NCDS');
    expect(parsed.moduleKey).toBe('NCDS');
    expect(parsed.rowCount).toBe(2);
    expect(parsed.headers).toEqual(['ลำดับ', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล', 'สถานะการคัดกรองตนเอง']);
    expect(parsed.rows).toEqual([
      {
        rowIndex: 0,
        tambon: 'บ้านกลาง',
        record: {
          ลำดับ: 1,
          คำนำหน้า: 'นาง',
          'ชื่อ-นามสกุล': 'ทดสอบ หนึ่ง',
          ตำบล: 'บ้านกลาง',
          สถานะการคัดกรองตนเอง: 'ดำเนินการสำเร็จ',
        },
      },
      {
        rowIndex: 1,
        tambon: 'บ้านหนุน',
        record: {
          ลำดับ: 2,
          คำนำหน้า: 'นาย',
          'ชื่อ-นามสกุล': 'ทดสอบ สอง',
          ตำบล: ' บ้านหนุน ',
          สถานะการคัดกรองตนเอง: 'ยังไม่ดำเนินการ',
        },
      },
    ]);
    expect(parsed.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('skips blank row 4 and mandatorily strips เลขบัตรประชาชน for ELDERLY_WAIT (PDPA Data Minimization)', async () => {
    const xlsx = buildSyntheticXlsx([
      ['รายชื่อผู้สูงอายุรอคัดกรอง'],
      ['ปีงบประมาณ 2570'],
      ['ลำดับ', 'เลขบัตรประชาชน', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'อายุ (ปี)', 'ตำบล', 'อสม.รับผิดชอบ'],
      ['', '', '', '', '', '', ''], // blank row 4 in real 3doctor ELDERLY_WAIT exports
      [1, '1234567890123', 'นาย', 'ตัวอย่าง หนึ่ง', 68, 'บ้านกลาง', 'ทดสอบ หนึ่ง'],
      [2, '9876543210987', 'นาง', 'ตัวอย่าง สอง', 74, 'เตาปูน', 'ทดสอบ สอง'],
    ]);

    const parsed = await parseExcelBuffer(xlsx, 'ELDERLY_WAIT');
    expect(parsed.moduleKey).toBe('ELDERLY_WAIT');
    expect(parsed.rowCount).toBe(2);
    expect(parsed.headers).not.toContain('เลขบัตรประชาชน');

    for (const row of parsed.rows) {
      expect(Object.hasOwn(row.record, 'เลขบัตรประชาชน')).toBe(false);
      const serialized = JSON.stringify(row.record);
      expect(serialized).not.toContain('เลขบัตรประชาชน');
      expect(serialized).not.toContain('1234567890123');
      expect(serialized).not.toContain('9876543210987');
    }

    expect(parsed.rows[0]?.tambon).toBe('บ้านกลาง');
    expect(parsed.rows[1]?.tambon).toBe('เตาปูน');

    // Hash invariance: workbooks differing ONLY in stripped เลขบัตรประชาชน yield identical contentHash
    const xlsxDifferentPid = buildSyntheticXlsx([
      ['รายชื่อผู้สูงอายุรอคัดกรอง'],
      ['ปีงบประมาณ 2570'],
      ['ลำดับ', 'เลขบัตรประชาชน', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'อายุ (ปี)', 'ตำบล', 'อสม.รับผิดชอบ'],
      ['', '', '', '', '', '', ''],
      [1, '1111111111111', 'นาย', 'ตัวอย่าง หนึ่ง', 68, 'บ้านกลาง', 'ทดสอบ หนึ่ง'],
      [2, '0000000000000', 'นาง', 'ตัวอย่าง สอง', 74, 'เตาปูน', 'ทดสอบ สอง'],
    ]);
    const parsedDifferentPid = await parseExcelBuffer(xlsxDifferentPid, 'ELDERLY_WAIT');
    expect(parsedDifferentPid.contentHash).toBe(parsed.contentHash);
  });

  it('produces identical contentHash for identical data across separately generated workbooks', async () => {
    const matrix = [
      ['Title'],
      ['Subtitle'],
      ['ลำดับ', 'ตำบล', 'สถานะนับคาร์บตนเอง'],
      [1, 'บ้านกลาง', 'ดำเนินการสำเร็จ'],
    ];

    const first = await parseExcelBuffer(buildSyntheticXlsx(matrix), 'CARB');
    const second = await parseExcelBuffer(buildSyntheticXlsx(matrix), 'CARB');
    expect(first.contentHash).toBe(second.contentHash);

    const changed = await parseExcelBuffer(
      buildSyntheticXlsx([
        ['Title'],
        ['Subtitle'],
        ['ลำดับ', 'ตำบล', 'สถานะนับคาร์บตนเอง'],
        [1, 'บ้านกลาง', 'ยังไม่ดำเนินการ'],
      ]),
      'CARB',
    );
    expect(changed.contentHash).not.toBe(first.contentHash);
  });
});

describe('parseExcelBuffer — headerRows: 2 (ELDERLY_OK merged 9-dimension headers)', () => {
  it('merges row 3 + row 4 headers, maps all 9 dimensions, formats birth year CE->BE, and strips เลขบัตรประชาชน', async () => {
    const xlsx = buildSyntheticXlsx([
      ['รายงานผลการคัดกรองผู้สูงอายุ 9 ด้าน'],
      ['อำเภอสอง จังหวัดแพร่'],
      [
        'ลำดับ',
        'เลขบัตรประชาชน',
        'คำนำหน้า',
        'ชื่อ-นามสกุล',
        'วัน/เดือน/ปี(เกิด)',
        'ตำบล',
        'สรุปผล',
        'ผู้คัดกรอง',
        'ผลการคัดกรอง',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
      ],
      [
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        'ด้านที่ 1',
        'ด้านที่ 2',
        'ด้านที่ 3',
        'ด้านที่ 4',
        'ด้านที่ 5',
        'ด้านที่ 6',
        'ด้านที่ 7',
        'ด้านที่ 8',
        'ด้านที่ 9',
      ],
      [
        1,
        '1111111111111',
        'นาง',
        'ตัวอย่าง คัดกรองหนึ่ง',
        '1949-11-30',
        'บ้านกลาง',
        'ปกติ',
        'ทดสอบ หนึ่ง',
        'ปกติ',
        'ปกติ',
        'ปกติ',
        'ปกติ',
        'ปกติ',
        'ปกติ',
        'ปกติ',
        'ปกติ',
        'ปกติ',
      ],
      [
        2,
        '0000000000000',
        'นาย',
        'ตัวอย่าง คัดกรองสอง',
        '30/11/2492',
        'บ้านหนุน',
        'เสี่ยง',
        'ทดสอบ สอง',
        'ปกติ',
        'เสี่ยง',
        'ปกติ',
        'ปกติ',
        'ปกติ',
        'ปกติ',
        'ปกติ',
        'ปกติ',
        'เสี่ยง',
      ],
    ]);

    const parsed = await parseExcelBuffer(xlsx, 'ELDERLY_OK');
    expect(parsed.moduleKey).toBe('ELDERLY_OK');
    expect(parsed.rowCount).toBe(2);
    expect(parsed.headers).not.toContain('เลขบัตรประชาชน');
    expect(parsed.headers).toContain('ผลการคัดกรอง_ด้านที่ 1');
    expect(parsed.headers).toContain('ด้านที่ 2');
    expect(parsed.headers).toContain('ด้านที่ 9');

    expect(parsed.rows).toMatchObject([
      {
        rowIndex: 0,
        tambon: 'บ้านกลาง',
        prefix: 'นาง',
        full_name: 'ตัวอย่าง คัดกรองหนึ่ง',
        birth_year_be: '2492',
        summary_result: 'ปกติ',
        screener: 'ทดสอบ หนึ่ง',
        dim1: 'ปกติ',
        dim2: 'ปกติ',
        dim3: 'ปกติ',
        dim4: 'ปกติ',
        dim5: 'ปกติ',
        dim6: 'ปกติ',
        dim7: 'ปกติ',
        dim8: 'ปกติ',
        dim9: 'ปกติ',
      },
      {
        rowIndex: 1,
        tambon: 'บ้านหนุน',
        prefix: 'นาย',
        full_name: 'ตัวอย่าง คัดกรองสอง',
        birth_year_be: '2492',
        summary_result: 'เสี่ยง',
        screener: 'ทดสอบ สอง',
        dim1: 'ปกติ',
        dim2: 'เสี่ยง',
        dim3: 'ปกติ',
        dim4: 'ปกติ',
        dim5: 'ปกติ',
        dim6: 'ปกติ',
        dim7: 'ปกติ',
        dim8: 'ปกติ',
        dim9: 'เสี่ยง',
      },
    ]);
  });

  describe('the source row of a screened person (#182, ADR-0027)', () => {
    const TOP = [
      'ลำดับ',
      'เลขบัตรประชาชน',
      'คำนำหน้า',
      'ชื่อ-นามสกุล',
      'วัน/เดือน/ปี(เกิด)',
      'บ้านเลขที่',
      'หมู่ที่',
      'ตำบล',
      'อำเภอ',
      'จังหวัด',
      'ผลการคัดกรอง',
      ...Array.from({ length: 8 }, () => ''),
      'สรุปผล',
      'ผู้คัดกรอง',
    ];
    const SUB = [
      ...Array.from({ length: 10 }, () => ''),
      ...Array.from({ length: 9 }, (_, i) => `ด้านที่ ${i + 1}`),
      '',
      '',
    ];
    const PERSON = [
      1,
      '1111111111111',
      'นาง',
      'ตัวอย่าง คัดกรองหนึ่ง',
      '30/11/2492',
      '99/9',
      3,
      ' บ้านกลาง ',
      'สอง',
      'แพร่',
      ...Array.from({ length: 9 }, () => 'ปกติ'),
      'ปกติ',
      'ทดสอบ หนึ่ง',
    ];
    const parsePerson = (person: unknown[]) =>
      parseExcelBuffer(
        buildSyntheticXlsx([['รายงาน'], ['อำเภอสอง'], TOP, SUB, person]),
        'ELDERLY_OK',
      );

    it('keeps every column under its merged name, except the national ID', async () => {
      const parsed = await parsePerson(PERSON);
      expect(parsed.rows[0]?.record).toEqual({
        ลำดับ: 1,
        คำนำหน้า: 'นาง',
        'ชื่อ-นามสกุล': 'ตัวอย่าง คัดกรองหนึ่ง',
        'วัน/เดือน/ปี(เกิด)': '30/11/2492',
        บ้านเลขที่: '99/9',
        หมู่ที่: 3,
        ตำบล: ' บ้านกลาง ',
        อำเภอ: 'สอง',
        จังหวัด: 'แพร่',
        'ผลการคัดกรอง_ด้านที่ 1': 'ปกติ',
        'ด้านที่ 2': 'ปกติ',
        'ด้านที่ 3': 'ปกติ',
        'ด้านที่ 4': 'ปกติ',
        'ด้านที่ 5': 'ปกติ',
        'ด้านที่ 6': 'ปกติ',
        'ด้านที่ 7': 'ปกติ',
        'ด้านที่ 8': 'ปกติ',
        'ด้านที่ 9': 'ปกติ',
        สรุปผล: 'ปกติ',
        ผู้คัดกรอง: 'ทดสอบ หนึ่ง',
      });
      expect(Object.keys(parsed.rows[0]?.record ?? {})).toEqual(parsed.headers);
      expect(parsed.rows[0]).toMatchObject({ tambon: 'บ้านกลาง', birth_year_be: '2492' });
    });

    it('changes the content hash when any stored column changes, and only then', async () => {
      const { contentHash } = await parsePerson(PERSON);
      const changed = async (column: string, value: unknown) =>
        (await parsePerson(PERSON.map((cell, i) => (TOP[i] === column ? value : cell))))
          .contentHash;

      expect(await changed('ลำดับ', 1)).toBe(contentHash);
      expect(await changed('เลขบัตรประชาชน', '0000000000000')).toBe(contentHash);
      expect(await changed('ลำดับ', 2)).not.toBe(contentHash);
      expect(await changed('บ้านเลขที่', '99/8')).not.toBe(contentHash);
      expect(await changed('หมู่ที่', 4)).not.toBe(contentHash);
      expect(await changed('อำเภอ', 'อื่น')).not.toBe(contentHash);
      expect(await changed('จังหวัด', 'อื่น')).not.toBe(contentHash);
      // The same year of birth, another day
      expect(await changed('วัน/เดือน/ปี(เกิด)', '29/11/2492')).not.toBe(contentHash);
    });

    it.each(['UTC', 'Asia/Bangkok', 'America/New_York'])(
      'keeps the day of a birth date that is a date cell, on a computer in %s',
      async (timeZone) => {
        vi.stubEnv('TZ', timeZone);
        try {
          const birthDate = { t: 'n', v: 18232, z: 'dd/mm/yyyy' }; // 30 November 1949
          const parsed = await parsePerson(PERSON.map((cell, i) => (i === 4 ? birthDate : cell)));
          expect(parsed.rows[0]?.record['วัน/เดือน/ปี(เกิด)']).toBe('1949-11-30T00:00:00.000Z');
          expect(parsed.rows[0]?.birth_year_be).toBe('2492');
        } finally {
          vi.unstubAllEnvs();
        }
      },
    );
  });

  it('rejects malformed matrices, invalid moduleKey, and filters prototype-polluting headers', async () => {
    await expect(parseWorksheetMatrix([['only row 1']], 'NCDS')).rejects.toThrow(/header/i);
    await expect(parseWorksheetMatrix([['r1'], ['r2'], ['r3']], 'ELDERLY_OK')).rejects.toThrow(
      /header/i,
    );
    await expect(
      parseWorksheetMatrix([['r1'], ['r2'], ['ตำบล'], ['บ้านกลาง']], 'toString' as never),
    ).rejects.toThrow(/Invalid moduleKey/);

    const parsed = await parseWorksheetMatrix(
      [
        ['Title'],
        ['Subtitle'],
        ['ลำดับ', '__proto__', 'constructor', 'ตำบล'],
        [1, 'polluted', 'polluted', 'บ้านกลาง'],
      ],
      'NCDS',
    );
    expect(parsed.headers).toEqual(['ลำดับ', 'ตำบล']);
    expect(Object.hasOwn(parsed.rows[0]?.record ?? {}, '__proto__')).toBe(false);
    expect(Object.hasOwn(parsed.rows[0]?.record ?? {}, 'constructor')).toBe(false);
  });
});
