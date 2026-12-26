import { describe, expect, it } from 'vitest';
import { makeRegistrySummary } from './test-fixtures';
import { describeResult } from './filters';
import {
  NO_FILTERS,
  parseFilters,
  parsePlace,
  parseTab,
  parseVolunteers,
  setFilters,
  setPlace,
  setVolunteers,
  type PersonalFilters,
} from './view';

const params = (query: string) => new URLSearchParams(query);

describe('URL of /personal (ADR-0014)', () => {
  it('opens the list for links made when it was the first tab', () => {
    expect(parseTab(params(''))).toBe('vulnerable');
    expect(parseTab(params('hospcode=GA0000588'))).toBe('list');
    expect(parseTab(params('page=3'))).toBe('list');
    // The former analytics tab, with or without a filter of the list
    expect(parseTab(params('tab=analytics&doctorGap=missing_any'))).toBe('vulnerable');
    expect(parseTab(params('tab=completeness'))).toBe('completeness');
    expect(parseTab(params('tab=population'))).toBe('population');
    expect(parseTab(params('tab=vulnerable&tambon=บ้านกลาง'))).toBe('vulnerable');
    expect(parseTab(params('tab=unknown'))).toBe('vulnerable');
  });

  it('reads back every filter it writes', () => {
    const filters = {
      ...NO_FILTERS,
      page: 2,
      hospcode: 'GA1',
      village: 'บ้านกลาง|3',
      ageBand: '80-up',
      doctorGap: 'missing_any',
      livingAlone: '1',
      homeWithoutOsk: '1',
      noPhone: '1',
      noHospcode: '1',
      detailState: 'synced',
    } as const;
    const next = params('');
    setFilters(next, filters);
    expect(parseFilters(next)).toEqual(filters);
    expect(parseTab(next)).toBe('list');

    setFilters(next, NO_FILTERS);
    expect(next.toString()).toBe('tab=list');
  });

  it('reads back the list of อสม., apart from the page of the list of people', () => {
    const next = params('tab=list&page=4&show=table');
    expect(parseVolunteers(next)).toEqual({
      show: 'chart',
      volunteerUnit: '',
      load: '',
      volunteerPage: 1,
    });
    setVolunteers(next, { show: 'list', volunteerUnit: 'GA1', load: 'people30', volunteerPage: 2 });
    expect(parseVolunteers(next)).toEqual({
      show: 'list',
      volunteerUnit: 'GA1',
      load: 'people30',
      volunteerPage: 2,
    });
    expect(parseTab(next)).toBe('doctors');
    expect(next.get('page')).toBe('4');
    // Not the unit of กลุ่มเปราะบาง, and a load that the API will refuse
    expect(parseVolunteers(params('unit=GA2&load=x&volunteerPage=0'))).toMatchObject({
      volunteerUnit: '',
      load: 'x',
      volunteerPage: 1,
    });
  });

  it('reads back the chart and the table', () => {
    const next = params('');
    setPlace(next, { measure: 'aged80Alone', by: 'village', unit: 'GA1' });
    expect(parsePlace(next)).toEqual({
      measure: 'aged80Alone',
      show: 'chart',
      by: 'village',
      unit: 'GA1',
    });
    setPlace(next, { show: 'table', by: 'tambon', unit: '' });
    expect(parsePlace(next)).toMatchObject({ show: 'table', by: 'tambon', unit: '' });
    // A chart has no tambons and a table has no villages
    expect(parsePlace(params('by=tambon')).by).toBe('unit');
    expect(parsePlace(params('show=table&by=village&unit=GA1'))).toMatchObject({
      by: 'unit',
      unit: '',
    });
    expect(parsePlace(params('measure=unknown')).measure).toBe('dependents');
  });
});

describe('describeResult', () => {
  const { hospcodes } = makeRegistrySummary();
  const say = (total: number, change: Partial<PersonalFilters>) =>
    describeResult(total, { ...NO_FILTERS, search: '', ...change }, hospcodes);

  it('names every active filter', () => {
    expect(say(5000, {})).toBe('รายชื่อทั้งหมด 5,000 คน');
    expect(
      say(12, {
        elderlyGroup: 'homebound_or_bedridden',
        doctorGap: 'missing_any',
        hospcode: 'GA1',
        detailState: 'synced',
      }),
    ).toBe('พบ 12 คนที่ติดบ้านหรือติดเตียง มีหมอไม่ครบ 3 คน อยู่ในพื้นที่ของ รพ.สต.บ้านหนึ่ง และดึงรายละเอียดแล้ว');
    expect(say(3, { ageBand: '80-up', livingAlone: '1', village: 'บ้านกลาง|3' })).toBe(
      'พบ 3 คนที่มีอายุ 80 ปีขึ้นไป อยู่คนเดียวตามทะเบียน และอยู่หมู่ที่ 3 ต.บ้านกลาง',
    );
  });

  it('has words for each filter, also for a value that it does not know', () => {
    const values: Partial<PersonalFilters> = {
      hospcode: 'GA9',
      tambon: 'x',
      village: 'x',
      status: 'x',
      ageBand: 'x',
      elderlyGroup: 'x',
      oskStatus: 'x',
      disease: 'x',
      doctorGap: 'missing_doctor2',
      livingAlone: '1',
      homeWithoutOsk: '1',
      noPhone: '1',
      noHospcode: '1',
      volunteer: 'x',
      detailState: 'pending',
      activeState: 'inactive',
      search: 'x',
    };
    for (const [name, value] of Object.entries(values)) {
      expect(say(1, { [name]: value }), name).toMatch(/^พบ 1 คนที่./);
    }
  });

  it('says that nobody fits', () => {
    expect(say(0, { search: 'สมมุติ' })).toBe('ไม่พบผู้ที่ตรงกับคำค้น “สมมุติ”');
    expect(say(8, { activeState: 'all' })).toBe('รายชื่อทั้งหมด 8 คน รวมผู้ที่ไม่พบในระบบ 3 หมอแล้ว');
  });
});
