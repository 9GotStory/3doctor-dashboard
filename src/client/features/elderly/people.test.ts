import { describe, expect, it } from 'vitest';
import type { ElderlyPeopleExportResponse } from '@/types/api';
import { buildPeopleRows, describeResult } from './people';
import { makePerson } from './test-fixtures';

type Exported = ElderlyPeopleExportResponse['records'][number];

const SOURCE = {
  คำนำหน้า: 'นาย',
  'ชื่อ-นามสกุล': 'สมมติ ตัวอย่าง',
  'อายุ (ปี)': 84,
  บ้านเลขที่: '12/3',
  หมู่ที่: '1',
  ตำบล: 'บ้านกลาง',
  อำเภอ: 'สอง',
  จังหวัด: 'แพร่',
  'อสม.รับผิดชอบ': 'นางทดลอง ตัวอย่าง',
  หน่วยบริการ: 'รพ.สต.ตัวอย่างหนึ่ง',
  ชื่อหมู่บ้าน: 'บ้านตัวอย่าง',
  หมายเหตุใหม่: 'มาจากต้นทาง',
  unit_code: '90001',
};
const waiting: Exported = { ...makePerson(), birthYear: null, source: SOURCE };
const screened: Exported = {
  ...makePerson({
    name: 'คัดกรองแล้ว ตัวอย่าง',
    group: 'oneOrTwo',
    lastYearRisks: null,
    dependency: null,
    houseNumber: '45/6',
    villageNo: 9,
    villageName: 'บ้านวังดิน',
    results: ['risk', null, ...Array.from({ length: 7 }, () => 'normal' as const)],
  }),
  birthYear: 2485,
  source: null,
};
const build = (...records: Exported[]) => buildPeopleRows({ records, hasLastYear: true }, true);
const columnsOf = (rows: ReturnType<typeof build>) => Object.keys(rows[0] ?? {});

describe('the Excel file of the list (#107)', () => {
  it('keeps every column of the waiting list, with what the page shows after them', () => {
    const rows = build(waiting);
    expect(columnsOf(rows)).toEqual([
      'คำนำหน้า',
      'ชื่อ-นามสกุล',
      'อายุ (ปี)',
      'บ้านเลขที่',
      'หมู่ที่',
      'ชื่อหมู่บ้าน',
      'ตำบล',
      'อำเภอ',
      'จังหวัด',
      'หน่วยบริการ',
      'อสม.รับผิดชอบ',
      'หมายเหตุใหม่',
      'กลุ่มศักยภาพ',
      'ผลของปีก่อน',
      'ผลการคัดกรองปีนี้',
    ]);
    expect(rows[0]).toMatchObject({
      บ้านเลขที่: '12/3',
      กลุ่มศักยภาพ: 'ติดบ้าน',
      ผลของปีก่อน: 'พบความเสี่ยง 4 ด้าน',
      ผลการคัดกรองปีนี้: 'รอคัดกรอง',
    });
  });

  it('keeps every column of the screened list, with the nine results', () => {
    const rows = build(screened);
    expect(columnsOf(rows).slice(0, 10)).toEqual([
      'คำนำหน้า',
      'ชื่อ-นามสกุล',
      'อายุ (ปี)',
      'ปีเกิด (พ.ศ.)',
      'บ้านเลขที่',
      'หมู่ที่',
      'ชื่อหมู่บ้าน',
      'ตำบล',
      'หน่วยบริการ',
      'ผู้คัดกรอง',
    ]);
    expect(rows[0]).toMatchObject({
      'ปีเกิด (พ.ศ.)': 2485,
      ผู้คัดกรอง: 'นางทดลอง ตัวอย่าง',
      บ้านเลขที่: '45/6',
      หมู่ที่: 9,
      ชื่อหมู่บ้าน: 'บ้านวังดิน',
      'ด้านที่ 1 ความคิดความจำ': 'พบความเสี่ยง',
      'ด้านที่ 2 การเคลื่อนไหวของร่างกาย': 'ไม่ทราบผล',
      'ด้านที่ 3 การขาดสารอาหาร': 'ปกติ',
    });
  });

  // Rows of a year that was synced before the source rows were kept (#186)
  it('says so where nobody knows the house number or the village', () => {
    const old = { ...screened, houseNumber: null };
    const rows = build(old, { ...old, villageNo: null, villageName: '' });
    expect(rows).toMatchObject([
      { บ้านเลขที่: 'ไม่มีข้อมูล', หมู่ที่: 9, ชื่อหมู่บ้าน: 'บ้านวังดิน' },
      { บ้านเลขที่: 'ไม่มีข้อมูล', หมู่ที่: 'ไม่มีข้อมูล', ชื่อหมู่บ้าน: '' },
    ]);
  });

  it('keeps what the file says in place of a house number', () => {
    expect(build({ ...screened, houseNumber: '-', villageNo: null })[0]).toMatchObject({
      บ้านเลขที่: '-',
      หมู่ที่: '',
    });
  });

  it('names the tambon where the source row does not', () => {
    const rows = build({ ...waiting, source: { 'ชื่อ-นามสกุล': 'สมมติ ตัวอย่าง', หมู่ที่: '1' } });
    expect(rows[0]).toMatchObject({ หมู่ที่: '1', ตำบล: 'บ้านกลาง' });
  });

  it('tells a person without any known result from one with some', () => {
    const none = Array.from({ length: 9 }, () => null);
    const rows = build(
      { ...screened, group: null, results: none },
      { ...screened, group: null, results: ['normal', ...none.slice(1)] },
    );
    expect(rows.map((row) => row['ผลการคัดกรองปีนี้'])).toEqual([
      'คัดกรองแล้ว แต่ไม่ทราบผลทุกด้าน',
      'คัดกรองแล้ว แต่ไม่ทราบผลบางด้าน',
    ]);
  });

  it('gives both kinds of rows the same columns', () => {
    const [first, second] = build(waiting, screened);
    expect(Object.keys(second ?? {})).toEqual(Object.keys(first ?? {}));
    expect(first).toMatchObject({ ผู้คัดกรอง: '', 'ด้านที่ 1 ความคิดความจำ': '' });
    expect(first).toMatchObject({ บ้านเลขที่: '12/3', หมู่ที่: '1' });
    expect(second).toMatchObject({ บ้านเลขที่: '45/6', 'อสม.รับผิดชอบ': '' });
  });
});

describe('describeResult', () => {
  it.each([
    [null, 'waiting' as const, 'รอคัดกรอง'],
    [Array(9).fill('normal'), 'normal' as const, 'ผลปกติทุกด้าน'],
    [[null, ...Array(8).fill('normal')], null, 'ไม่พบความเสี่ยงในด้านที่ทราบผล ไม่ทราบผลด้านความคิดความจำ'],
  ])('puts %j into words', (results, group, words) => {
    expect(describeResult(makePerson({ results, group }), true)).toBe(words);
  });
});
