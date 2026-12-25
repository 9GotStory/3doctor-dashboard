import { describe, expect, it } from 'vitest';
import { getRiskShareBin, RISK_SHARE_BINS } from '@shared/index';
import { buildShareBins, buildUniformGroups, describeRecords } from './record-spread';
import { makeResults, makeResultsTotal } from './test-fixtures';

const nobody = { volunteers: 0, people: 0 };
const { screeners } = makeResultsTotal();

describe('how the results spread over the อสม. (#106)', () => {
  it('counts those who recorded one result for everyone, without calling it a mistake', () => {
    const text = describeRecords(screeners);
    expect(text).toBe(
      'อสม. ที่คัดกรองตั้งแต่ 5 คนขึ้นไปมี 10 คน ในจำนวนนี้ 3 คนบันทึกว่าทุกคนมีผลปกติ และ 1 คนบันทึกว่าทุกคนพบความเสี่ยง รวมคิดเป็นร้อยละ 40.0 และครอบคลุมผู้สูงอายุ 27 คน ผลที่เหมือนกันทุกคนอาจตรงกับสภาพจริงของผู้สูงอายุกลุ่มนั้น หรืออาจเกิดจากวิธีคัดกรองและวิธีบันทึก จึงควรทบทวนร่วมกับหน่วยบริการก่อนนำผลของแต่ละหน่วยบริการมาเปรียบเทียบกัน',
    );
    expect(text).not.toMatch(/ผิด|บกพร่อง/);
  });

  it('leaves out a kind that nobody recorded', () => {
    const uniform = { normal: nobody, risk: { volunteers: 2, people: 12 } };
    expect(describeRecords({ ...screeners, uniform })).toContain(
      'ในจำนวนนี้ 2 คนบันทึกว่าทุกคนพบความเสี่ยง คิดเป็นร้อยละ 20.0',
    );
  });

  it('says so when there is no such อสม., or nobody screened enough people', () => {
    const uniform = { normal: nobody, risk: nobody };
    expect(describeRecords({ all: 12, compared: 10, uniform })).toBe(
      'อสม. ที่คัดกรองตั้งแต่ 5 คนขึ้นไปมี 10 คน และไม่มีคนใดบันทึกผลเหมือนกันให้ผู้สูงอายุทุกคน',
    );
    expect(describeRecords({ all: 3, compared: 0, uniform })).toBe(
      'ยังไม่มี อสม. ที่คัดกรองตั้งแต่ 5 คนขึ้นไป จึงยังดูการกระจายตัวไม่ได้',
    );
  });

  it('names every bin like the Worker fills it', () => {
    const bins = buildShareBins(Array.from({ length: RISK_SHARE_BINS }, (_, i) => i));
    const nameOf = (atRisk: number, people: number) =>
      bins[getRiskShareBin(atRisk, people)]?.longName;
    expect(nameOf(0, 8)).toBe('ทุกคนมีผลปกติ');
    expect(nameOf(1, 10)).toBe('พบความเสี่ยงไม่เกินร้อยละ 10');
    expect(nameOf(2, 10)).toBe('พบความเสี่ยงมากกว่าร้อยละ 10 ถึงร้อยละ 20');
    expect(nameOf(19, 20)).toBe('พบความเสี่ยงมากกว่าร้อยละ 90 แต่ไม่ถึงร้อยละ 100');
    expect(nameOf(8, 8)).toBe('ทุกคนพบความเสี่ยง');
    expect(bins.map((bin) => bin.name).slice(0, 4)).toEqual(['0', '1–10', '11–20', '21–30']);
    expect(bins.filter((bin) => bin.isUniform).map((bin) => bin.name)).toEqual(['0', '100']);
  });

  it('shows only the units that have some, beside all their อสม. who screened', () => {
    const { groups, others } = buildUniformGroups(makeResults().units);
    expect(groups.map((g) => [g.code, g.total, g.stages, g.note])).toEqual([
      ['90003', 4, { risk: 1, normal: 3 }, 'จาก 12 คน'],
      ['90001', 4, { risk: 1, normal: 3 }, 'จาก 12 คน'],
    ]);
    expect(others).toBe(1);
  });
});
