import { NCDS_STATUS_COLUMNS } from '@shared/index';
import { describe, expect, it } from 'vitest';
import { makeVolunteer } from './test-fixtures';
import {
  buildUnitPoints,
  describeUnits,
  sortByNotStarted,
  sortByProgress,
  summarizeUnits,
} from './units';

/** `{ A: '3x000000 1x110000' }` gives unit A three volunteers not started and one with two items. */
function makeUnits(spec: Record<string, string>) {
  const records = Object.entries(spec).flatMap(([code, groups]) =>
    groups.split(' ').flatMap((group) => {
      const [count, items] = group.split('x');
      return Array.from({ length: Number(count) }, () =>
        makeVolunteer(items ?? '', { unit_code: code, สังกัดหน่วยบริการ: `รพ.สต.${code}` }),
      );
    }),
  );
  return summarizeUnits(records).units;
}
const codes = (units: ReadonlyArray<{ code: string }>) => units.map((u) => u.code);

describe('summarizeUnits (#88)', () => {
  it('groups by unit code and counts volunteers without a unit apart', () => {
    const citizens = NCDS_STATUS_COLUMNS[1];
    const { units, withoutUnit } = summarizeUnits([
      makeVolunteer('110000', {
        สังกัดหน่วยบริการ: 'โรงพยาบาลส่งเสริมสุขภาพตำบลตัวอย่าง',
        [citizens]: 'ดำเนินการสำเร็จ (1,203 คน)',
      }),
      makeVolunteer('010000', { ตำบล: 'บ้านหนุน', [citizens]: 'ดำเนินการสำเร็จ (4 คน)' }),
      makeVolunteer('000000', { unit_code: undefined }),
    ]);
    expect(withoutUnit).toBe(1);
    expect(units).toHaveLength(1);
    expect(units[0]).toMatchObject({
      code: '90001',
      name: 'รพ.สต.ตัวอย่าง',
      tambons: ['บ้านกลาง', 'บ้านหนุน'],
      total: 2,
      citizensScreened: 1207,
      withoutHeadCount: 0,
      itemsDone: [1, 2, 0, 0, 0, 0],
    });
  });

  it('tells a missing head count from nobody screened', () => {
    const citizens = NCDS_STATUS_COLUMNS[1];
    const stated = makeVolunteer('010000', { [citizens]: 'ดำเนินการสำเร็จ (4 คน)' });
    const unstated = makeVolunteer('010000', { [citizens]: 'ดำเนินการสำเร็จ' });
    const pending = makeVolunteer('000000');
    const read = (...records: Parameters<typeof summarizeUnits>[0]) =>
      summarizeUnits(records).units[0];
    expect(read(pending)).toMatchObject({ citizensScreened: 0, withoutHeadCount: 0 });
    expect(read(unstated, pending)).toMatchObject({ citizensScreened: null, withoutHeadCount: 1 });
    expect(read(unstated, stated)).toMatchObject({ citizensScreened: 4, withoutHeadCount: 1 });
  });
});

describe('unit order and the sentence above the views (#88)', () => {
  const units = makeUnits({
    A: '1x000000 3x111111',
    B: '2x000000 2x110000',
    C: '1x000000 1x111000',
  });

  it('puts the largest share not started first, and the least progress first', () => {
    expect(codes(sortByNotStarted(units))).toEqual(['B', 'C', 'A']);
    expect(codes(sortByProgress(units))).toEqual(['B', 'C', 'A']);
    const [ahead, behind] = [makeUnits({ A: '1x000000 1x111111' }), makeUnits({ B: '2x100000' })];
    expect(codes(sortByNotStarted([...behind, ...ahead]))).toEqual(['A', 'B']);
    expect(codes(sortByProgress([...ahead, ...behind]))).toEqual(['B', 'A']);
  });

  it('names the units with the largest share, ties included', () => {
    expect(describeUnits(units, true)).toBe(
      'หน่วยบริการที่มีสัดส่วน อสม. ที่ยังไม่ได้เริ่มงานมากที่สุด คือ รพ.สต.B และรพ.สต.C แห่งละร้อยละ 50.0',
    );
    expect(describeUnits(makeUnits({ A: '1x000000 2x110000', B: '1x110000' }), false)).toBe(
      'หน่วยบริการที่มีสัดส่วน อสม. ที่ไม่ได้เริ่มงานมากที่สุด คือ รพ.สต.A ร้อยละ 33.3',
    );
    expect(describeUnits(makeUnits({ A: '1x000000', B: '1x000000' }), true)).toBe(
      'ทุกหน่วยบริการมีสัดส่วน อสม. ที่ยังไม่ได้เริ่มงานเท่ากัน คือ ร้อยละ 100.0',
    );
    expect(describeUnits(makeUnits({ A: '1x110000', B: '1x110000' }), true)).toBe(
      'อสม. ทุกคนในทุกหน่วยบริการเริ่มงานแล้ว',
    );
  });
});

describe('buildUnitPoints (#88)', () => {
  const points = (spec: Record<string, string>, isRunning = true) => {
    const units = makeUnits(spec);
    return buildUnitPoints(units[0]!, units, isRunning);
  };

  it('ranks the unit, then names what can be done next and what nobody has done', () => {
    expect(points({ A: '2x000000 1x010000 1x110000', B: '3x000000 1x110000' })).toEqual([
      'อสม. 2 คน จาก 4 คน ยังไม่ได้เริ่มงานรายการใดเลย คิดเป็นสัดส่วนมากเป็นอันดับ 2 จากหน่วยบริการ 2 แห่ง',
      'อสม. 1 คนคัดกรองประชาชนแล้ว แต่ยังไม่ได้คัดกรองตนเอง ซึ่งเป็นรายการที่ทำได้ทันที',
      'อสม. 1 คนคัดกรองทั้งตนเองและประชาชนแล้ว งานที่ควรทำต่อคือการให้คำแนะนำ',
      'งาน 4 รายการที่ยังไม่มี อสม. คนใดทำ ได้แก่ การให้คำแนะนำ การสร้าง อสค. การเยี่ยมบ้าน และการร่วมรณรงค์',
    ]);
  });

  it('says when other units share the rank', () => {
    expect(points({ A: '1x000000 1x111111', B: '1x000000 1x111111', C: '1x110000' })[0]).toBe(
      'อสม. 1 คน จาก 2 คน ยังไม่ได้เริ่มงานรายการใดเลย คิดเป็นสัดส่วนมากเป็นอันดับ 1 ร่วมกับหน่วยบริการอื่นอีก 1 แห่ง จากทั้งหมด 3 แห่ง',
    );
  });

  it('gives no rank to a unit that stands alone', () => {
    expect(points({ A: '1x000000 1x111111' })).toEqual([
      'อสม. 1 คน จาก 2 คน ยังไม่ได้เริ่มงานรายการใดเลย',
      'ทุกรายการมี อสม. ทำแล้วเท่ากัน รายการละ 1 คน จาก 2 คน',
    ]);
  });

  it.each([
    ['3x000000', ['ยังไม่มี อสม. คนใดเริ่มงาน']],
    ['3x111111', ['อสม. ทุกคนทำครบทั้ง 6 รายการแล้ว']],
    [
      '3x111111 1x111101',
      ['อสม. ทุกคนเริ่มงานแล้ว', 'รายการที่มีผู้ทำน้อยที่สุดคือการเยี่ยมบ้าน มี อสม. ทำแล้ว 3 คน จาก 4 คน'],
    ],
    ['1x111101', ['อสม. ทุกคนเริ่มงานแล้ว', 'ยังไม่มี อสม. คนใดทำการเยี่ยมบ้าน']],
  ])('words %s without a zero count', (spec, expected) => {
    expect(points({ A: spec })).toEqual(expected);
  });

  it('does not ask for more work in a year that has ended', () => {
    expect(points({ A: '1x000000 1x010000 1x110000' }, false)).toEqual([
      'อสม. 1 คน จาก 3 คน ไม่ได้เริ่มงานรายการใดเลย',
      'อสม. 1 คนคัดกรองประชาชนแล้ว แต่ไม่ได้คัดกรองตนเอง',
      'อสม. 1 คนคัดกรองทั้งตนเองและประชาชนแล้ว แต่ไม่ได้ให้คำแนะนำ',
      'งาน 4 รายการที่ไม่มี อสม. คนใดทำ ได้แก่ การให้คำแนะนำ การสร้าง อสค. การเยี่ยมบ้าน และการร่วมรณรงค์',
    ]);
  });
});
