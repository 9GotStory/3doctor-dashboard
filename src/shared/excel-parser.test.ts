import * as XLSX from 'xlsx';
import { describe, expect, it, vi } from 'vitest';
import type { DatasetModuleKey } from './budget-year';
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

  it('skips blank row 4 and stores the masked national ID of ELDERLY_WAIT as the source sends it', async () => {
    const xlsx = buildSyntheticXlsx([
      ['รายชื่อผู้สูงอายุรอคัดกรอง'],
      ['ปีงบประมาณ 2570'],
      ['ลำดับ', 'เลขบัตรประชาชน', 'คำนำหน้า', 'ชื่อ-นามสกุล', 'อายุ (ปี)', 'ตำบล', 'อสม.รับผิดชอบ'],
      ['', '', '', '', '', '', ''], // blank row 4 in real 3doctor ELDERLY_WAIT exports
      [1, '12345678XXXXX', 'นาย', 'ตัวอย่าง หนึ่ง', 68, 'บ้านกลาง', 'ทดสอบ หนึ่ง'],
      [2, '98765432XXXXX', 'นาง', 'ตัวอย่าง สอง', 74, 'เตาปูน', 'ทดสอบ สอง'],
    ]);

    const parsed = await parseExcelBuffer(xlsx, 'ELDERLY_WAIT');
    expect(parsed.moduleKey).toBe('ELDERLY_WAIT');
    expect(parsed.rowCount).toBe(2);
    expect(parsed.rows.map((row) => row.record['เลขบัตรประชาชน'])).toEqual([
      '12345678XXXXX',
      '98765432XXXXX',
    ]);
    expect(parsed.rows.map((row) => row.tambon)).toEqual(['บ้านกลาง', 'เตาปูน']);
    expect(parsed.cutIdCount).toBe(0);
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
  it('merges row 3 + row 4 headers, maps all 9 dimensions and formats birth year CE->BE', async () => {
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
        '11111111XXXXX',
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
        '00000000XXXXX',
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
      '11111111XXXXX',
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

    it('keeps every column under its merged name', async () => {
      const parsed = await parsePerson(PERSON);
      expect(parsed.rows[0]?.record).toEqual({
        ลำดับ: 1,
        เลขบัตรประชาชน: '11111111XXXXX',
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
      expect(await changed('เลขบัตรประชาชน', '00000000XXXXX')).not.toBe(contentHash);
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

describe('every cell of a source file is kept (#183, ADR-0027)', () => {
  const TITLES = [['รายงานตัวอย่าง'], ['อำเภอสอง', '', 'ปีงบประมาณ 2570']];
  /** Three of the files have one header row. The screened list has two. */
  const FILES: [DatasetModuleKey, unknown[][]][] = [
    ['NCDS', []],
    ['CARB', []],
    ['ELDERLY_WAIT', []],
    ['ELDERLY_OK', [['', '', '', '', '', '']]],
  ];

  describe.each(FILES)('%s', (moduleKey, secondHeaderRow) => {
    const parse = (headers: unknown[], rows: unknown[][], titles: unknown[][] = TITLES) =>
      parseExcelBuffer(
        buildSyntheticXlsx([...titles, headers, ...secondHeaderRow, ...rows]),
        moduleKey,
      );

    it('names a column with a blank header by its position, when it holds a value', async () => {
      const parsed = await parse(
        ['ลำดับ', '', 'ตำบล', ' ', 'หมายเหตุ'],
        [
          [1, '', 'บ้านกลาง', '', '', ''],
          [2, ' ', 'บ้านหนุน', 'มีค่า', '', 'นอกหัวตาราง'],
        ],
      );
      expect(parsed.headers).toEqual(['ลำดับ', 'ตำบล', 'คอลัมน์ที่ 4', 'หมายเหตุ', 'คอลัมน์ที่ 6']);
      expect(parsed.rows.map((row) => row.record)).toEqual([
        { ลำดับ: 1, ตำบล: 'บ้านกลาง', 'คอลัมน์ที่ 4': '', หมายเหตุ: '', 'คอลัมน์ที่ 6': '' },
        {
          ลำดับ: 2,
          ตำบล: 'บ้านหนุน',
          'คอลัมน์ที่ 4': 'มีค่า',
          หมายเหตุ: '',
          'คอลัมน์ที่ 6': 'นอกหัวตาราง',
        },
      ]);
    });

    it('keeps every column of a repeated header, and reads the first one', async () => {
      const parsed = await parse(
        ['ลำดับ', 'ตำบล', 'ตำบล', 'หมายเหตุ (2)', 'หมายเหตุ', 'หมายเหตุ'],
        [[1, 'บ้านกลาง', 'บ้านหนุน', 'ก', 'ข', 'ค']],
      );
      expect(parsed.rows[0]?.record).toEqual({
        ลำดับ: 1,
        ตำบล: 'บ้านกลาง',
        'ตำบล (2)': 'บ้านหนุน',
        'หมายเหตุ (2)': 'ก',
        หมายเหตุ: 'ข',
        'หมายเหตุ (3)': 'ค',
      });
      expect(parsed.rows[0]?.tambon).toBe('บ้านกลาง');
    });

    it('keeps a row with any value, and skips a row that is empty throughout', async () => {
      const parsed = await parse(
        ['ลำดับ', 'ชื่อ-นามสกุล', 'ตำบล'],
        [
          ['', '', ''],
          [1, 'ทดสอบ หนึ่ง', 'บ้านกลาง'],
          ['', 'ทดสอบ สอง', 'บ้านหนุน'],
          [' ', '', ''],
          ['', '', 'เตาปูน'],
        ],
      );
      expect(parsed.rowCount).toBe(3);
      expect(parsed.rows.map((row) => [row.rowIndex, row.tambon])).toEqual([
        [0, 'บ้านกลาง'],
        [1, 'บ้านหนุน'],
        [2, 'เตาปูน'],
      ]);
    });

    it('returns the two title lines', async () => {
      const row = [[1, 'บ้านกลาง']];
      expect((await parse(['ลำดับ', 'ตำบล'], row)).titleLines).toEqual([
        'รายงานตัวอย่าง',
        'อำเภอสอง ปีงบประมาณ 2570',
      ]);
      expect((await parse(['ลำดับ', 'ตำบล'], row, [['รายงาน'], ['']])).titleLines).toEqual([
        'รายงาน',
        '',
      ]);
    });

    it('gives one content hash for one content, and another when any stored part changes', async () => {
      const headers = ['ลำดับ', 'ตำบล', '', 'หมายเหตุ', 'หมายเหตุ'];
      const row = [1, 'บ้านกลาง', 'ก', 'ข', 'ค'];
      const { contentHash } = await parse(headers, [row]);
      const hashOf = async (...args: Parameters<typeof parse>) =>
        (await parse(...args)).contentHash;

      expect(await hashOf(headers, [row, ['', '', '', '', '']])).toBe(contentHash);
      expect(await hashOf(headers, [[1, 'บ้านกลาง', 'อื่น', 'ข', 'ค']])).not.toBe(contentHash);
      expect(await hashOf(headers, [[1, 'บ้านกลาง', 'ก', 'ข', 'อื่น']])).not.toBe(contentHash);
      expect(await hashOf(headers, [row, ['', 'บ้านหนุน', '', '', '']])).not.toBe(contentHash);
      expect(await hashOf(headers, [row], [['รายงานอื่น'], ['อำเภอสอง']])).not.toBe(contentHash);
      // A header without a single value is stored in the list of headers only
      expect(await hashOf([...headers, 'ใหม่'], [])).not.toBe(await hashOf(headers, []));
    });

    // The source writes the time of the export into a title line of the elderly lists
    it('gives one content hash for one content that is exported twice', async () => {
      const area = 'ข้อมูลพื้นที่ : อำเภอสอง จังหวัดแพร่ จำนวน 1 รายการ';
      const exported = (secondLine: string) =>
        parse(['ลำดับ', 'ตำบล'], [[1, 'บ้านกลาง']], [['รายงานตัวอย่าง'], [secondLine]]);
      const first = await exported(`${area} ข้อมูล ณ วันที่ 2026-12-27 14:18:08`);

      expect(first.titleLines[1]).toBe(`${area} ข้อมูล ณ วันที่ 2026-12-27 14:18:08`);
      for (const later of ['2026-12-28 08:06:59', '28-12-2569']) {
        const { contentHash } = await exported(`${area} ข้อมูล ณ วันที่ ${later}`);
        expect(contentHash).toBe(first.contentHash);
      }
      const otherArea = await exported('ข้อมูลพื้นที่ : อื่น ข้อมูล ณ วันที่ 2026-12-27 14:18:08');
      expect(otherArea.contentHash).not.toBe(first.contentHash);
    });

    it.each([
      ['1234567890123'],
      [1234567890123],
      ['1 2345 67890 12 3'],
      ['1-2345-67890-12-3'],
      ["'1234567890123"],
      ['เลข 1234567890123 ซ้ำ'],
      ['เลข 1-2345-67890-12-3 ซ้ำ'],
    ])('cuts the full national ID %s to its first 8 digits, under any header', async (fullId) => {
      const parsed = await parse(
        ['ลำดับ', 'เลขบัตรประชาชน', '', 'ตำบล', 'หมายเหตุ'],
        [
          [1, fullId, '', 'บ้านกลาง', ''],
          [2, '', fullId, 'บ้านหนุน', fullId],
        ],
      );
      expect(parsed.headers).toEqual(['ลำดับ', 'เลขบัตรประชาชน', 'คอลัมน์ที่ 3', 'ตำบล', 'หมายเหตุ']);
      const [first, second] = parsed.rows.map((row) => row.record);
      for (const cell of [first?.['เลขบัตรประชาชน'], second?.['คอลัมน์ที่ 3'], second?.['หมายเหตุ']]) {
        expect(cell).toContain('12345678XXXXX');
      }
      expect(JSON.stringify(parsed.rows).replace(/[\s-]/g, '')).not.toMatch(/123456789/);
      expect(parsed.cutIdCount).toBe(3);
    });

    it('leaves a long decimal, a range of dates and a telephone number alone', async () => {
      const cells = [
        71.41666666666667,
        '71.41666666666667',
        '1-1-2568 - 30-9-2569',
        '081-234-5678 123',
        '0812345678 123',
      ];
      const parsed = await parseWorksheetMatrix(
        [['รายงาน'], ['อำเภอสอง'], ['ตำบล', 'ก', 'ข', 'ค', 'ง', 'จ'], ['บ้านกลาง', ...cells]],
        'ELDERLY_WAIT',
      );
      expect(parsed.cutIdCount).toBe(0);
      expect(parsed.rows[0]).toMatchObject({
        // Kept to 10 decimals: more of them would be 13 digits in a row, which D1 refuses
        record: { ก: 71.4166666667, ข: '71.4166666667', ค: cells[2], ง: cells[3], จ: cells[4] },
      });
    });

    it('cuts a full national ID outside the data rows too', async () => {
      const parsed = await parse(
        ['ลำดับ', '1111111111111', 'ตำบล'],
        [[1, 'ก', 'บ้านกลาง']],
        [['ผู้ส่งออก 1111111111111'], ['อำเภอสอง']],
      );
      expect(parsed.titleLines[0]).toBe('ผู้ส่งออก 11111111XXXXX');
      expect(parsed.headers).toEqual(['ลำดับ', '11111111XXXXX', 'ตำบล']);
      expect(parsed.cutIdCount).toBe(2);
    });

    it('leaves other numbers as they are', async () => {
      const cells = ['081-234-5678, 02-123-4567', '30-11-2492', 71.5, '99/9', '123456789012'];
      const parsed = await parse(['ก', 'ข', 'ค', 'ง', 'จ', 'ตำบล'], [[...cells, 'บ้านกลาง']]);
      expect(Object.values(parsed.rows[0]?.record ?? {}).slice(0, 5)).toEqual(cells);
      expect(parsed.cutIdCount).toBe(0);
    });

    // The cells are equal after the cut. With one hash the sync would skip the file, and nobody
    // would learn that the source sends full numbers now
    it('gives another content hash when the source starts to send full national IDs', async () => {
      const hashOf = async (id: string) =>
        (await parse(['เลขบัตรประชาชน', 'ตำบล'], [[id, 'บ้านกลาง']])).contentHash;
      expect(await hashOf('1111111111111')).not.toBe(await hashOf('11111111XXXXX'));
    });

    it('drops reserved keys', async () => {
      const parsed = await parse(
        ['ลำดับ', '__proto__', 'constructor', 'ตำบล'],
        [[1, 'x', 'y', 'บ้านกลาง']],
      );
      expect(parsed.headers).toEqual(['ลำดับ', 'ตำบล']);
      expect(parsed.rows[0]?.record).toEqual({ ลำดับ: 1, ตำบล: 'บ้านกลาง' });
    });
  });
});
