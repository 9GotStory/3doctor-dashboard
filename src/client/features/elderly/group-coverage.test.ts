import { describe, expect, it } from 'vitest';
import { buildCoveragePanels, type CoveragePanel } from './group-coverage';
import { makeRegistry, makeTotal } from './test-fixtures';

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
    expect(find(panels, 'dependency').note).toBe('ไม่รวมผู้ที่ไม่ทราบกลุ่ม 15 คน');
    expect(find(panels, 'sex').note).toBe('ไม่รวมผู้ที่ไม่ทราบเพศ 5 คน');
  });

  it('has no groups, and nothing to say, for a missing source', () => {
    const panels = panelsOf({ registry: null, yearOnYear: null, ageBands: [work(30, 20)] });
    expect(panels.map((p) => [p.key, p.groups.length, p.note])).toEqual([
      ['age', 1, null],
      ['sex', 0, null],
      ['dependency', 0, null],
      ['lastYear', 0, null],
    ]);
  });
});
