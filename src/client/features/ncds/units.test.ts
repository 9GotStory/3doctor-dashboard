import { NCDS_STATUS_COLUMNS } from '@shared/index';
import { describe, expect, it } from 'vitest';
import { makeVolunteer } from './test-fixtures';
import { buildUnitPoints, sortByNotStarted, sortByProgress, summarizeUnits } from './units';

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

describe('unit order (#88)', () => {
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
});

describe('buildUnitPoints (#88)', () => {
  const points = (items: string, isRunning = true) =>
    buildUnitPoints(makeUnits({ A: items })[0]!, isRunning);

  it('says only what the figures of the card do not', () => {
    expect(points('2x000000 1x010000 1x110000')).toEqual([
      'อสม. 1 คนคัดกรองทั้งตนเองและประชาชนแล้ว แต่ยังไม่ให้คำแนะนำ',
      'งานที่ยังไม่มี อสม. ทำ ได้แก่ ให้คำแนะนำ สร้าง อสค. เยี่ยมบ้าน และร่วมรณรงค์',
    ]);
    expect(points('1x110000', false)).toEqual([
      'อสม. 1 คนคัดกรองทั้งตนเองและประชาชนแล้ว แต่ไม่ได้ให้คำแนะนำ',
      'งานที่ไม่มี อสม. ทำ ได้แก่ ให้คำแนะนำ สร้าง อสค. เยี่ยมบ้าน และร่วมรณรงค์',
    ]);
  });

  it.each([
    ['3x000000', []],
    ['3x111111', []],
    ['1x000000 1x111111', []],
    ['3x111111 1x111101', ['งานที่มี อสม. ทำน้อยที่สุด คือ เยี่ยมบ้าน 3 จาก 4 คน']],
    ['3x111111 1x111100', ['งานที่มี อสม. ทำน้อยที่สุด ได้แก่ เยี่ยมบ้าน และร่วมรณรงค์ รายการละ 3 จาก 4 คน']],
    ['1x111101', ['งานที่ยังไม่มี อสม. ทำ คือ เยี่ยมบ้าน']],
  ])('words %s', (items, expected) => {
    expect(points(items)).toEqual(expected);
  });
});
