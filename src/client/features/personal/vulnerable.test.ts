import { describe, expect, it, vi } from 'vitest';
import {
  makeCounts,
  makeGroup,
  makeRegistrySummary,
  makeVillageRow,
  makeVulnerable,
} from './test-fixtures';
import {
  describeCare,
  describeLiving,
  describePlaces,
  describeRegistry,
  rankUnits,
  rankVillages,
} from './vulnerable';

vi.mock('@/features/overview/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/overview/format')>()),
  keepWords: (text: string) => text,
}));

const headline = (overrides: Parameters<typeof makeRegistrySummary>[0] = {}) =>
  describeRegistry(makeRegistrySummary(overrides)).join('');

describe('describeRegistry', () => {
  it('says who is registered and how many have three doctors', () => {
    expect(headline()).toBe(
      'ทะเบียน 3 หมอของอำเภอสองมีประชากร 5,000 คน ใน 85 หมู่บ้าน มีผู้ที่ติดบ้านหรือติดเตียง 100 คน ในจำนวนนี้ 40 คนยังมีหมอไม่ครบ 3 คน และประชากรทั้งทะเบียนร้อยละ 57.0 มีหมอครบ 3 คน',
    );
  });

  it('counts the share of those with details while the rest wait', () => {
    const { syncMeta } = makeRegistrySummary();
    expect(headline({ syncMeta: { ...syncMeta, detailSyncedCount: 4000 } })).toMatch(
      /และผู้ที่ดึงรายละเอียดแล้วร้อยละ 71\.3 มีหมอครบ 3 คน$/,
    );
    expect(headline({ syncMeta: { ...syncMeta, detailSyncedCount: 0 } })).not.toContain('ร้อยละ');
  });

  it('leaves out what is not there', () => {
    const { syncMeta } = makeRegistrySummary();
    const none = {
      villages: 0,
      withThreeDoctors: 0,
      dependents: 0,
      dependentsWithoutThreeDoctors: 0,
    };
    expect(headline({ headline: none })).toBe(
      'ทะเบียน 3 หมอของอำเภอสองมีประชากร 5,000 คน และประชากรทั้งทะเบียนร้อยละ 0.0 มีหมอครบ 3 คน',
    );
    expect(headline({ headline: { ...none, dependents: 5 } })).toContain(
      'มีผู้ที่ติดบ้านหรือติดเตียง 5 คน ซึ่งมีหมอครบ 3 คนแล้วทุกคน',
    );
    expect(headline({ syncMeta: { ...syncMeta, activeCount: 0 }, headline: none })).toBe(
      'ยังไม่มีรายชื่อในทะเบียน 3 หมอ',
    );
  });
});

describe('describeCare', () => {
  it('says what is missing and where most of those people are', () => {
    expect(describeCare(makeVulnerable())).toBe(
      'ผู้ที่ติดบ้านหรือติดเตียง 100 คน มี อสม. ดูแลแล้ว 99 คน และ 40 คนยังมีหมอไม่ครบ 3 คน โดย 39 คนอยู่ในพื้นที่ของหน่วยบริการ 3 แห่ง ได้แก่ รพ.สต.บ้านหนึ่ง รพ.สต.บ้านสอง และ รพ.สอง นอกจากนี้ 25 คนเป็นคนเดียวในทะเบียนที่อยู่บ้านเลขที่นั้น และมี 6 คนที่มีเบอร์โทรศัพท์ซึ่งใช้ติดต่อได้',
    );
  });

  it('says when everybody has all of it, and when there is nobody', () => {
    const district = makeCounts({ homebound: 12, dependentsWithDoctor1: 12 });
    expect(describeCare(makeVulnerable({ district, units: [] }))).toBe(
      'ผู้ที่ติดบ้านหรือติดเตียง 12 คนมี อสม. ดูแลครบทุกคน และมีหมอครบ 3 คนทุกคน และไม่มีผู้ใดมีเบอร์โทรศัพท์ที่ใช้ได้ในทะเบียน',
    );
    expect(describeCare(makeVulnerable({ district: makeCounts() }))).toBe(
      'ไม่พบผู้ที่ติดบ้านหรือติดเตียงในทะเบียน',
    );
  });
});

describe('describePlaces', () => {
  const top = 'ได้แก่ รพ.สต.บ้านหนึ่ง รพ.สต.บ้านสอง และ รพ.สอง';

  it('adds the range of the share to the first measure', () => {
    expect(describePlaces('dependents', makeVulnerable())).toBe(
      `ผู้ที่ติดบ้านหรือติดเตียงมี 100 คน หน่วยบริการที่มีจำนวนมากที่สุด 3 อันดับแรก ${top} รวม 93 คน หรือร้อยละ 93.0 ของทั้งอำเภอ สัดส่วนของผู้ที่ติดบ้านหรือติดเตียงในกลุ่มผู้สูงอายุตามทะเบียนต่างกันไปในแต่ละหน่วยบริการ ตั้งแต่ร้อยละ 2.5 ถึงร้อยละ 12.0 จึงควรตรวจสอบว่าหน่วยบริการที่มีสัดส่วนต่ำประเมินผู้สูงอายุครบแล้วหรือไม่`,
    );
  });

  it('names the three units with the most for the others', () => {
    const data = makeVulnerable();
    expect(describePlaces('incomplete', data)).toBe(
      `ผู้ที่ติดบ้านหรือติดเตียงซึ่งยังมีหมอไม่ครบ 3 คนมี 40 คน หน่วยบริการที่มีจำนวนมากที่สุด 3 อันดับแรก ${top} รวม 39 คน หรือร้อยละ 97.5 ของทั้งอำเภอ`,
    );
    expect(describePlaces('aged80Alone', data)).toBe(
      `ผู้ที่มีอายุ 80 ปีขึ้นไปและอยู่คนเดียวตามทะเบียนมี 30 คน หน่วยบริการที่มีจำนวนมากที่สุด 3 อันดับแรก ${top} รวม 27 คน หรือร้อยละ 90.0 ของทั้งอำเภอ`,
    );
  });

  it('never takes a missing record of อสค. for a missing caregiver', () => {
    const text = describePlaces('noOsk', makeVulnerable());
    expect(text).toContain(`มี 64 คน หน่วยบริการที่มีจำนวนมากที่สุด 3 อันดับแรก ${top}`);
    expect(text).toContain('หน่วยบริการ 2 แห่งแทบไม่มีบันทึกสมาชิก อสค.');
    expect(text).toContain('อาจหมายถึงยังไม่ได้บันทึก ไม่ใช่ไม่มีผู้ดูแล');
  });

  it('does not rank when few units have anybody', () => {
    const units = [
      makeGroup('GA1', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านหนึ่ง', { homebound: 6 }),
      makeGroup('GA2', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านสอง'),
    ];
    const district = makeCounts({ homebound: 6 });
    expect(describePlaces('dependents', makeVulnerable({ district, units }))).toBe(
      'ผู้ที่ติดบ้านหรือติดเตียงมี 6 คน อยู่ในพื้นที่ของ รพ.สต.บ้านหนึ่ง',
    );
    expect(describePlaces('aged80Alone', makeVulnerable({ district, units }))).toBe(
      'ไม่พบผู้ที่มีอายุ 80 ปีขึ้นไปและอยู่คนเดียวตามทะเบียนในทะเบียน',
    );
  });
});

describe('describeLiving', () => {
  it('speaks of the registry, never of the fact', () => {
    expect(describeLiving(makeVulnerable())).toBe(
      'ตามทะเบียน ผู้สูงอายุ 300 คนเป็นคนเดียวที่อยู่บ้านเลขที่นั้น ในจำนวนนี้ 30 คนมีอายุ 80 ปีขึ้นไป อีก 400 คนอยู่กับผู้สูงอายุด้วยกันเท่านั้น และมีบ้าน 35 หลังที่ผู้สูงอายุอยู่กับเด็กอายุต่ำกว่า 15 ปี โดยไม่มีผู้ที่มีอายุ 15 ถึง 59 ปีอยู่ด้วย',
    );
  });
});

describe('describeLiving without house numbers', () => {
  it('does not say that everybody lives with somebody', () => {
    const aged60Living = { alone: 0, onlyAged60: 0, withOthers: 0, unknown: 12 };
    expect(describeLiving(makeVulnerable({ aged60Living, aged60HomesWithChildrenOnly: 0 }))).toBe(
      'ทะเบียนไม่มีบ้านเลขที่ที่ใช้ได้ของผู้สูงอายุ จึงยังบอกไม่ได้ว่าผู้สูงอายุอยู่กับผู้ใด',
    );
  });
});

describe('rankings', () => {
  it('names units with equal counts in the order of the chart', () => {
    const units = ['ง', 'ข', 'ค', 'ก'].map((name, i) =>
      makeGroup(`GA${i}`, `โรงพยาบาลส่งเสริมสุขภาพตำบล${name}`, { homebound: 5 }),
    );
    const data = makeVulnerable({ district: makeCounts({ homebound: 20 }), units });
    const names = rankUnits('dependents', data).map((u) => u.name);
    expect(names).toEqual(['รพ.สต.ก', 'รพ.สต.ข', 'รพ.สต.ค', 'รพ.สต.ง']);
    expect(describePlaces('dependents', data)).toContain('ได้แก่ รพ.สต.ก รพ.สต.ข และ รพ.สต.ค');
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
      note: 'ร้อยละ 12.0 ของผู้สูงอายุ 400 คน',
      hasVillages: true,
    });
  });

  it('gives no share of fewer than ten people', () => {
    const villages = [
      makeVillageRow({ villageNo: 1, homebound: 9, dependentsWithoutThreeDoctors: 2 }),
      makeVillageRow({ villageNo: 2, homebound: 10, dependentsWithoutThreeDoctors: 1 }),
    ];
    const notes = rankVillages('incomplete', makeVulnerable({ villages }), '').map((v) => v.note);
    expect(notes).toEqual(['', 'ร้อยละ 10.0 ของผู้ที่ติดบ้านหรือติดเตียง 10 คน']);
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
