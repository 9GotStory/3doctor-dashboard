import { describe, expect, it, vi } from 'vitest';
import {
  makeCounts,
  makeGroup,
  makeRegistrySummary,
  makeVillageRow,
  makeVulnerable,
} from './test-fixtures';
import { describeAssessment, describeRegistry, rankUnits, rankVillages } from './vulnerable';

vi.mock('@/features/overview/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/overview/format')>()),
  keepWords: (text: string) => text,
}));

const headline = (overrides: Parameters<typeof makeRegistrySummary>[0] = {}) =>
  describeRegistry(makeRegistrySummary(overrides)).join('');

describe('describeRegistry', () => {
  it('says how many homebound and bedridden people have three doctors', () => {
    expect(headline()).toBe('ผู้ที่ติดบ้านหรือติดเตียง 100 คน มีหมอครบ 3 คนแล้ว 60 คน');
  });

  it('leaves out what is not there', () => {
    const { syncMeta } = makeRegistrySummary();
    const none = {
      villages: 0,
      withThreeDoctors: 0,
      dependents: 0,
      dependentsWithoutThreeDoctors: 0,
    };
    expect(headline({ headline: none })).toBe('ทะเบียน 3 หมอมีประชากร 5,000 คน');
    const dependents = (all: number, incomplete: number) =>
      headline({
        headline: { ...none, dependents: all, dependentsWithoutThreeDoctors: incomplete },
      });
    expect(dependents(5, 0)).toBe('ผู้ที่ติดบ้านหรือติดเตียง 5 คน มีหมอครบ 3 คนแล้วทุกคน');
    expect(dependents(5, 5)).toBe('ผู้ที่ติดบ้านหรือติดเตียง 5 คน ยังมีหมอไม่ครบ 3 คนทุกคน');
    expect(dependents(1, 0)).toBe('ผู้ที่ติดบ้านหรือติดเตียง 1 คน มีหมอครบ 3 คนแล้ว');
    expect(headline({ syncMeta: { ...syncMeta, activeCount: 0 }, headline: none })).toBe(
      'ยังไม่มีรายชื่อในทะเบียน 3 หมอ',
    );
  });
});

describe('describeAssessment', () => {
  const unit = (aged60Dependents: number, aged60 = 100) => ({ aged60, aged60Dependents });

  it('gives the range of the share and what a low one may mean', () => {
    expect(describeAssessment(makeVulnerable().units)).toBe(
      'สัดส่วนของผู้ที่ติดบ้านหรือติดเตียงในกลุ่มผู้สูงอายุของแต่ละหน่วยบริการอยู่ระหว่างร้อยละ 2.5 ถึงร้อยละ 12.0 หน่วยบริการที่มีสัดส่วนต่ำอาจยังประเมินผู้สูงอายุไม่ครบ จำนวนจึงอาจต่ำกว่าความเป็นจริง',
    );
  });

  it('is blank without a difference, or below the ratio that is asked for', () => {
    expect(describeAssessment([unit(5)])).toBe('');
    expect(describeAssessment([unit(5), unit(5), unit(4, 9)])).toBe('');
    expect(describeAssessment([unit(5), unit(9)], 2)).toBe('');
    expect(describeAssessment([unit(5), unit(10)], 2)).not.toBe('');
  });
});

describe('rankings', () => {
  it('orders units with equal counts by name', () => {
    const units = ['ง', 'ข', 'ค', 'ก'].map((name, i) =>
      makeGroup(`GA${i}`, `โรงพยาบาลส่งเสริมสุขภาพตำบล${name}`, { homebound: 5 }),
    );
    const data = makeVulnerable({ district: makeCounts({ homebound: 20 }), units });
    const names = rankUnits('dependents', data).map((u) => u.name);
    expect(names).toEqual(['รพ.สต.ก', 'รพ.สต.ข', 'รพ.สต.ค', 'รพ.สต.ง']);
  });

  it('links no village that the list cannot be narrowed to', () => {
    const villages = [
      makeVillageRow({ tambon: '', villageNo: 3, homebound: 1 }),
      makeVillageRow({ villageNo: 100, homebound: 1 }),
    ];
    const rows = rankVillages('dependents', makeVulnerable({ villages }), '');
    expect(rows.map((r) => r.filters)).toEqual([null, null]);
  });

  it('puts the largest first and people without a unit last', () => {
    const units = rankUnits('dependents', makeVulnerable());
    expect(units.map(({ code, count }) => [code, count])).toEqual([
      ['GA1', 50],
      ['GA2', 25],
      ['GA3', 18],
      ['GA4', 5],
      ['__UNASSIGNED__', 2],
    ]);
    expect(units[0]).toMatchObject({
      name: 'รพ.สต.บ้านหนึ่ง',
      // 50 people, two of them under 60 or of unknown age
      note: '12.0% ของผู้สูงอายุ',
      hasVillages: true,
    });
  });

  it('gives no share of fewer than ten people', () => {
    const villages = [
      makeVillageRow({ villageNo: 1, homebound: 9, dependentsWithoutThreeDoctors: 2 }),
      makeVillageRow({ villageNo: 2, homebound: 10, dependentsWithoutThreeDoctors: 1 }),
    ];
    const notes = rankVillages('incomplete', makeVulnerable({ villages }), '').map((v) => v.note);
    expect(notes).toEqual(['', '10.0% ของผู้ที่ติดบ้านหรือติดเตียง']);
  });

  it('links a village to its people, except those without a หมู่', () => {
    const rows = rankVillages('dependents', makeVulnerable(), 'GA1');
    expect(rows).toHaveLength(17);
    expect(rows[0]).toMatchObject({
      name: 'หมู่ที่ 1 บ้านตัวอย่าง',
      count: 5,
      filters: {
        village: 'บ้านกลาง|1',
        elderlyGroup: 'homebound_or_bedridden',
        detailState: 'synced',
      },
    });
    expect(rows.at(-1)).toMatchObject({
      name: 'ไม่ระบุหมู่ ต.บ้านกลาง',
      count: 30,
      filters: null,
    });
    // Numbers repeat between tambons, so the whole district names them
    expect(rankVillages('dependents', makeVulnerable(), '')[0]?.name).toBe('หมู่ที่ 1 บ้านอื่น ต.หัวเมือง');
  });
});
