import { NCDS_STATUS_COLUMNS } from '@shared/index';
import { describe, expect, it } from 'vitest';
import { makeVolunteer } from './test-fixtures';
import {
  buildVolunteerRows,
  describeResult,
  filterVolunteers,
  suggestFilters,
  type VolunteerFilters,
} from './volunteers';

const ALL: VolunteerFilters = { search: '', unitCode: null, stage: null };
const OTHER = {
  unit_code: '90002',
  ตำบล: 'บ้านหนุน',
  สังกัดหน่วยบริการ: 'โรงพยาบาลส่งเสริมสุขภาพตำบลตัวอย่าง',
};
const rows = buildVolunteerRows([
  makeVolunteer('000000', { คำนำหน้า: 'นาง', 'ชื่อ-นามสกุล': 'ข  ตัวอย่าง' }),
  makeVolunteer('000000', { 'ชื่อ-นามสกุล': 'ง ตัวอย่าง', unit_code: undefined }),
  makeVolunteer('111111', { 'ชื่อ-นามสกุล': 'ก ตัวอย่าง', ...OTHER }),
  makeVolunteer('110000', { 'ชื่อ-นามสกุล': 'ค ตัวอย่าง' }),
]);
const names = (list: typeof rows) => list.map((row) => row.name[3]);

describe('buildVolunteerRows (#89)', () => {
  it('sorts by unit, then by name without its prefix, with unknown units last', () => {
    expect(rows.map((row) => row.name)).toEqual([
      'นายก ตัวอย่าง',
      'นางข  ตัวอย่าง',
      'นายค ตัวอย่าง',
      'นายง ตัวอย่าง',
    ]);
    expect(rows[0]?.unitName).toBe('รพ.สต.ตัวอย่าง');
    expect(rows[3]?.unitName).toBe('ยังไม่ระบุหน่วยบริการ');
  });

  it('names the next item and the citizens screened', () => {
    const citizens = (status: string) =>
      buildVolunteerRows([makeVolunteer('110000', { [NCDS_STATUS_COLUMNS[1]]: status })])[0];
    expect(citizens('ดำเนินการสำเร็จ (1,005 คน)')).toMatchObject({
      citizens: 1005,
      nextItem: 'ให้คำแนะนำ',
    });
    expect(citizens('ดำเนินการสำเร็จ')?.citizens).toBeNull();
    expect(citizens('ยังไม่ได้ดำเนินการ')).toMatchObject({
      citizens: 0,
      nextItem: 'คัดกรองประชาชน',
    });
    expect(rows[0]?.nextItem).toBeNull();
  });

  it('shows a name exactly as the worker masked it', () => {
    const [row] = buildVolunteerRows([makeVolunteer('000000', { 'ชื่อ-นามสกุล': 'สมชาย ต***' })]);
    expect(row?.name).toBe('นายสมชาย ต***');
  });
});

describe('filterVolunteers (#89)', () => {
  it.each<[string, Partial<VolunteerFilters>, string[]]>([
    ['nothing', {}, ['ก', 'ข', 'ค', 'ง']],
    ['a name, whatever its spaces', { search: 'นาง ข ตัวอย่าง' }, ['ข']],
    ['the short unit name', { search: 'รพ.สต.ตัวอย่าง' }, ['ก', 'ข', 'ค', 'ง']],
    ['the full unit name', { search: 'โรงพยาบาลส่งเสริม' }, ['ก']],
    ['a tambon', { search: 'บ้านหนุน' }, ['ก']],
    ['no status text', { search: 'ดำเนินการ' }, []],
    ['a unit', { unitCode: '90001' }, ['ข', 'ค']],
    ['a stage', { stage: 'notStarted' }, ['ข', 'ง']],
    ['all at once', { unitCode: '90001', stage: 'notStarted', search: 'ข' }, ['ข']],
  ])('filters by %s', (_, filters, expected) => {
    expect(names(filterVolunteers(rows, { ...ALL, ...filters }))).toEqual(expected);
  });
});

describe('describeResult (#89)', () => {
  it.each<[Partial<VolunteerFilters>, string | null, string]>([
    [{}, null, 'พบ อสม. 1,234 คน'],
    [{}, 'รพ.สต.ตัวอย่าง', 'พบ อสม. 1,234 คน ของ รพ.สต.ตัวอย่าง'],
    [{ search: ' ก ' }, null, 'พบ อสม. 1,234 คน ที่ตรงกับคำค้น “ก”'],
    [
      { stage: 'notStarted', search: 'ก' },
      'รพ.สต.ตัวอย่าง',
      'พบ อสม. 1,234 คน ของ รพ.สต.ตัวอย่าง ที่อยู่ในขั้น “ยังไม่ได้เริ่มงานรายการใดเลย” และตรงกับคำค้น “ก”',
    ],
  ])('states what %j of %s shows', (filters, unit, expected) => {
    expect(describeResult(1234, { ...ALL, ...filters }, unit, true)).toBe(expected);
  });
});

it('names the stages of a year that has ended without "yet" (#89)', () => {
  expect(describeResult(2, { ...ALL, stage: 'notStarted' }, null, false)).toBe(
    'พบ อสม. 2 คน ที่อยู่ในขั้น “ไม่ได้เริ่มงานรายการใดเลย”',
  );
});

describe('suggestFilters (#89)', () => {
  it('offers only the changes that find someone', () => {
    const filters: VolunteerFilters = { search: '', unitCode: '90002', stage: 'notStarted' };
    expect(suggestFilters(rows, filters)).toEqual([
      { label: 'ดูทุกหน่วยบริการ จะพบ 2 คน', filters: { ...filters, unitCode: null } },
      { label: 'ดูทุกขั้นของงาน จะพบ 1 คน', filters: { ...filters, stage: null } },
    ]);
  });

  it('offers a full reset when no single change helps', () => {
    expect(suggestFilters(rows, { search: 'ไม่มี', unitCode: '90002', stage: 'partial' })).toEqual([
      { label: 'ล้างตัวกรองทั้งหมด', filters: ALL },
    ]);
  });
});
