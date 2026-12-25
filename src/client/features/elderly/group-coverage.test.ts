import { describe, expect, it } from 'vitest';
import {
  buildCoveragePanels,
  describeCoverageGaps,
  describePanel,
  type CoveragePanel,
} from './group-coverage';
import { makeRegistry, makeTotal, makeYearOnYear } from './test-fixtures';

const work = (screened: number, waiting: number) => ({ screened, waiting });
const panelsOf = (overrides: Parameters<typeof makeTotal>[0]) =>
  buildCoveragePanels(makeTotal(overrides));
const find = (panels: CoveragePanel[], key: CoveragePanel['key']) =>
  panels.find((panel) => panel.key === key)!;

const none = work(0, 0);

describe('buildCoveragePanels', () => {
  it('leaves empty groups out and gives a small one no percentage', () => {
    const { groups, note } = find(
      panelsOf({
        ageBands: [work(30, 30), none, work(8, 2), none, none, none, work(3, 6)],
        ageOutside: work(1, 1),
      }),
      'age',
    );
    expect(groups.map((g) => [g.name, g.percent])).toEqual([
      ['60 ถึง 64 ปี', 50],
      ['70 ถึง 74 ปี', 80],
      ['90 ปีขึ้นไป', null],
    ]);
    expect(note).toBe('ไม่รวมผู้ที่มีอายุไม่ถึง 60 ปีหรือไม่ทราบปีเกิด 2 คน');
  });

  it('counts apart whom the registry does not know', () => {
    const panels = panelsOf({ registry: makeRegistry() });
    expect(find(panels, 'dependency').note).toBe('ไม่รวมผู้ที่ยังไม่ทราบกลุ่ม 15 คน');
    expect(find(panels, 'sex').note).toBe('ไม่รวมผู้ที่ยังไม่ทราบเพศ 5 คน');
  });

  it('marks a missing source instead of showing nobody', () => {
    const panels = panelsOf({ registry: null, yearOnYear: null });
    expect(panels.map((p) => [p.key, p.isMissing])).toEqual([
      ['age', false],
      ['sex', true],
      ['dependency', true],
      ['lastYear', true],
    ]);
  });
});

describe('the captions', () => {
  const panels = panelsOf({
    registry: makeRegistry(),
    yearOnYear: makeYearOnYear(),
    ageBands: [work(30, 20), work(29, 21), none, none, none, none, none],
  });

  it('names the group that is behind, or says that they are level', () => {
    expect(describePanel(find(panels, 'dependency'))).toBe(
      'ผู้สูงอายุติดบ้านได้รับการคัดกรองน้อยที่สุด คือร้อยละ 30.0 ขณะที่กลุ่มที่มากที่สุดคือร้อยละ 70.0 ทั้งนี้ไม่รวมกลุ่มที่มีไม่ถึง 10 คน',
    );
    expect(describePanel(find(panels, 'age'))).toBe(
      'ทุกกลุ่มคัดกรองแล้วใกล้เคียงกัน คือร้อยละ 58.0 ถึงร้อยละ 60.0',
    );
    expect(describePanel(find(panels, 'sex'))).toBe('ทุกกลุ่มคัดกรองแล้วเท่ากัน คือร้อยละ 60.0');
  });

  it('compares no groups that are too small, or empty', () => {
    const [age] = panelsOf({ ageBands: [work(30, 20), work(1, 2), none, none, none, none, none] });
    expect(describePanel(age!)).toBe('มีกลุ่มที่มีตั้งแต่ 10 คนขึ้นไปไม่ถึง 2 กลุ่ม จึงเทียบกันไม่ได้');
    expect(describePanel(panelsOf({})[0]!)).toBe('ไม่มีผู้สูงอายุที่ทราบกลุ่ม จึงเทียบกันไม่ได้');
  });

  it('says when a small group is left out of the claim', () => {
    const [age] = panelsOf({
      ageBands: [work(30, 20), work(29, 21), none, none, none, none, work(0, 9)],
    });
    expect(describePanel(age!)).toBe(
      'ทุกกลุ่มคัดกรองแล้วใกล้เคียงกัน คือร้อยละ 58.0 ถึงร้อยละ 60.0 ทั้งนี้ไม่รวมกลุ่มที่มีไม่ถึง 10 คน',
    );
  });

  it('answers with every group that is clearly behind', () => {
    const registry = makeRegistry();
    registry.dependency.bedridden = work(4, 8);
    expect(
      describeCoverageGaps(
        panelsOf({
          registry,
          yearOnYear: makeYearOnYear(),
          ageBands: [work(30, 20), work(29, 21), none, none, none, none, none],
        }),
        60,
      ),
    ).toBe(
      'กลุ่มที่ได้รับการคัดกรองน้อยกว่าผู้สูงอายุทั้งหมดอย่างชัดเจน ได้แก่ ผู้สูงอายุติดบ้าน (ร้อยละ 30.0) และผู้สูงอายุติดเตียง (ร้อยละ 33.3) ขณะที่ผู้สูงอายุทั้งหมดได้รับการคัดกรองร้อยละ 60.0',
    );
  });

  it('names what could not be compared', () => {
    const onlyAge = panelsOf({
      registry: null,
      yearOnYear: null,
      ageBands: [work(30, 20), work(29, 21), none, none, none, none, none],
    });
    expect(describeCoverageGaps(onlyAge, 60)).toBe(
      'ไม่มีกลุ่มใดได้รับการคัดกรองน้อยกว่าผู้สูงอายุทั้งหมดอย่างชัดเจน ทั้งนี้ยังเทียบตามเพศ กลุ่มในฐานข้อมูล อสม. และผลของปีก่อนไม่ได้',
    );
    expect(describeCoverageGaps(panelsOf({}), 60)).toBe('ยังไม่มีข้อมูลพอให้เทียบการคัดกรองของแต่ละกลุ่ม');
  });
});
