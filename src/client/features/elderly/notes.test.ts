import { describe, expect, it } from 'vitest';
import { getFiscalYearProgress } from '@/features/overview/pace';
import type { ElderlyResultsResponse, ElderlySummaryResponse } from '@/types/api';
import { buildListNotes, buildProgressNotes, buildResultsNotes } from './notes';
import type { ElderlyTotal } from './progress';
import {
  makeRegistry,
  makeResults,
  makeResultsTotal,
  makeResultsUnit,
  makeSummary,
  makeTotal,
  makeUnit,
  makeYearOnYear,
} from './test-fixtures';
import { buildUnits } from './units';

const NOW = new Date('2026-12-24T05:00:00Z');
const { quality } = makeTotal();

function progressNotes(
  overrides: Partial<ElderlyTotal> = {},
  summary: Partial<ElderlySummaryResponse> = {},
) {
  const data = makeSummary(summary);
  const year = getFiscalYearProgress(data.budgetYear, NOW);
  return buildProgressNotes(makeTotal(overrides), data, year, buildUnits(data.units, [], [])).join(
    '\n',
  );
}
const resultsNotes = (
  overrides: Parameters<typeof makeResultsTotal>[0] = {},
  data: Partial<ElderlyResultsResponse> = {},
  isRunning = true,
  summary: ElderlyTotal | null = makeTotal(),
) =>
  buildResultsNotes(makeResultsTotal(overrides), makeResults(data), summary, isRunning).join('\n');
const listNotes = (
  overrides: Partial<ElderlyTotal> = {},
  summary: Partial<ElderlySummaryResponse> = {},
) => buildListNotes(makeTotal(overrides), makeSummary(summary)).join('\n');

describe('notes of ความคืบหน้า (#162)', () => {
  it('says what the lines mean, and what the daily figures are', () => {
    const notes = progressNotes();
    expect(notes).toContain('ผู้สูงอายุ 9 ด้าน');
    expect(notes).toContain('เส้นวันนี้');
    expect(notes).toContain('อัตราต่อวันและเส้นประของกราฟถือว่างานกระจายเท่ากันทุกวัน');
    expect(notes).toContain('มีข้อมูลเพียง 1 วัน คือวันที่ 24 ธ.ค. 2569');
    expect(progressNotes({ trend: null })).toContain('ไม่มีกราฟรายวันเมื่อกรองตามตำบล');
    expect(progressNotes({ trend: [] })).toContain('จะแสดงหลังการซิงก์ครั้งถัดไป');
    const trend = ['2026-12-23', '2026-12-24'].map((date) => ({ date, screened: 1, waiting: 1 }));
    expect(progressNotes({ trend })).toContain('มีข้อมูล 2 วัน ตั้งแต่วันที่ 23 ธ.ค. 2569');
  });

  it('counts whom the charts leave out', () => {
    const notes = progressNotes(
      {
        groups: { normal: 30, oneOrTwo: 20, threeOrMore: 8 },
        withoutVolunteer: 6,
        registry: makeRegistry(),
        yearOnYear: makeYearOnYear(),
        ageOutside: { screened: 1, waiting: 1 },
        ageBands: [{ screened: 50, waiting: 30 }],
      },
      {
        units: [
          makeUnit(),
          makeUnit({ unitCode: '90002', unitName: 'รพ.สต.ว่าง', screened: 0, waiting: 0 }),
          makeUnit({ unitCode: '', screened: 3, waiting: 4 }),
        ],
      },
    );
    expect(notes).toContain('ผู้ที่คัดกรองแล้ว 2 คนมีผลไม่ครบทุกด้าน จึงไม่อยู่ในกลุ่มใด');
    expect(notes).toContain('ผู้รอคัดกรอง 6 คนไม่มีชื่อ อสม. หรือหน่วยบริการในบัญชี');
    expect(notes).toContain('ผู้สูงอายุ 7 คนยังระบุหน่วยบริการไม่ได้');
    expect(notes).toContain('บัญชีของปีงบประมาณ 2570 ไม่มีชื่อผู้สูงอายุของ รพ.สต.ว่าง');
    expect(notes).toContain('กราฟตามช่วงอายุไม่รวมผู้ที่มีอายุไม่ถึง 60 ปีหรือไม่ทราบปีเกิด 2 คน');
    expect(notes).toContain('กราฟตามเพศไม่รวมผู้ที่ไม่ทราบเพศ 5 คน');
    expect(notes).toContain('กราฟตามผลของปีก่อนไม่รวมผู้ที่คัดกรองแล้วแต่ไม่ทราบผล 2 คน');
    // ติดเตียง has five people
    expect(notes).toContain('กลุ่มที่มีไม่ถึง 10 คนแสดงเฉพาะจำนวน');
    expect(notes).toContain('คิดจากสัดส่วนที่พบในผู้ที่คัดกรองแล้ว');
  });

  it('says why a chart is not there', () => {
    const notes = progressNotes({}, { registryStatus: 'failed' });
    expect(notes).toContain('โหลดฐานข้อมูล อสม. ไม่สำเร็จ จึงไม่ทราบเพศ กลุ่มศักยภาพ');
    expect(notes).toContain('ไม่มีข้อมูลของปีก่อน');
    expect(notes).not.toMatch(/กลุ่มที่มีไม่ถึง|กราฟตาม/);
    const nobody = { risk: 0, normal: 0, waiting: 0, notListed: 0 };
    expect(
      progressNotes({ yearOnYear: makeYearOnYear({ risk: nobody, normal: nobody }) }),
    ).toContain('พื้นที่ที่เลือกไม่มีผลของปีก่อน');
  });

  it('speaks of a today line only where one is drawn', () => {
    const [unit] = makeSummary().units;
    const alone = progressNotes({ trend: null }, { units: [unit!] });
    expect(alone).not.toMatch(/เส้นวันนี้|เส้นประ/);
    expect(alone).toContain('อัตราต่อวันถือว่างานกระจายเท่ากันทุกวัน ไม่ใช่เป้าหมาย');
    const two = [makeUnit(), makeUnit({ unitCode: '90002', unitName: 'รพ.สต.สอง' })];
    expect(progressNotes({ trend: null }, { units: two })).toContain('เส้นวันนี้');
  });

  it('speaks of no pace for a year that has ended', () => {
    const notes = progressNotes(
      { trend: [{ date: '2026-08-31', screened: 80, waiting: 20 }], withoutVolunteer: 3 },
      { budgetYear: '2569' },
    );
    expect(notes).toContain('คือวันที่ 31 ส.ค. 2569');
    expect(notes).toContain('ผู้ที่ไม่ได้รับการคัดกรอง 3 คนไม่มีชื่อ อสม.');
    expect(notes).not.toMatch(/เส้นวันนี้|อัตราต่อวัน|ผู้รอ|คาดว่า/);
  });
});

describe('notes of ผลการคัดกรอง (#162)', () => {
  it('says where the names, the shares and the comparisons come from', () => {
    const notes = resultsNotes();
    expect(notes).toContain('สสอ.สอง เป็นผู้กำหนดชื่อด้านในหน้านี้');
    expect(notes).toContain('ควรได้รับการประเมินซ้ำที่หน่วยบริการก่อน');
    expect(notes).toContain('ผู้ที่ไม่ทราบเพศ ซึ่งมีไม่เกิน 20 คนในแต่ละด้าน');
    expect(notes).toContain('เฉพาะผู้ที่ทราบผลของด้านนั้นทั้งสองปี');
    expect(notes).toContain('หน่วยบริการที่ทราบผลไม่ถึง 50 คนไม่ลงสี');
    expect(notes).toContain('กลุ่มที่มีไม่ถึง 10 คน');
    expect(notes).toContain('ไม่ได้ระบุว่าผู้ที่พบความเสี่ยงได้รับการประเมินซ้ำหรือส่งต่อแล้วหรือไม่');
  });

  it('asks for a second look at uniform results, without calling them a mistake', () => {
    const notes = resultsNotes();
    expect(notes).toContain('นับเฉพาะ อสม. ที่คัดกรองตั้งแต่ 5 คนขึ้นไป');
    expect(notes).toContain('จึงควรทบทวนกับหน่วยบริการ');
    expect(notes).toContain('หน่วยบริการ 1 แห่งไม่อยู่ในกราฟ เพราะไม่มี อสม. ที่บันทึกผลเหมือนกันทุกคน');
    expect(notes).not.toMatch(/ผิด|บกพร่อง/);
    const nobody = { volunteers: 0, people: 0 };
    const screeners = { all: 3, compared: 0, uniform: { normal: nobody, risk: nobody } };
    const none = resultsNotes({ screeners });
    expect(none).toContain('จึงไม่แสดงการบันทึกผลของ อสม.');
    expect(none).not.toContain('ควรทบทวน');
  });

  it('counts whom the figures leave out', () => {
    const units = [...makeResults().units, makeResultsUnit({ unitCode: '', screened: 4 })];
    const summary = makeTotal({ quality: { ...quality, riskWithoutDimension: 7 } });
    const notes = resultsNotes({ screened: 103 }, { units }, true, summary);
    expect(notes).toContain('ผู้ที่คัดกรองแล้ว 3 คนทราบผลไม่ครบทุกด้านและยังไม่พบความเสี่ยง');
    expect(notes).toContain('ผู้ที่คัดกรองแล้ว 4 คนไม่ทราบหน่วยบริการ');
    expect(notes).toContain('ต้นทางสรุปว่า 7 คนมีความเสี่ยงแต่ไม่ได้ระบุด้าน');
  });

  it('says why women and men, or two years, are not compared', () => {
    const change = (part: object) =>
      makeResultsTotal().details.map((detail) => ({ ...detail, ...part }));
    const missing = resultsNotes(
      { details: change({ sex: null, sinceLastYear: null }) },
      { registryStatus: 'failed' },
    );
    expect(missing).toContain('โหลดฐานข้อมูล อสม. ไม่สำเร็จ จึงไม่เทียบเพศหญิงกับเพศชาย');
    expect(missing).toContain('ไม่มีข้อมูลของปีก่อน จึงไม่เทียบผลกับปีก่อน');
    const sex = { female: { risk: 2, normal: 3 }, male: { risk: 10, normal: 50 } };
    const few = resultsNotes({ details: change({ sex }) });
    expect(few).toContain('เฉพาะด้านที่แต่ละเพศมีผู้ทราบผลตั้งแต่ 10 คนขึ้นไป');
    expect(few).not.toContain('ไม่ทราบเพศ');
  });

  it('asks nobody to act on a year that has ended', () => {
    expect(resultsNotes({}, { budgetYear: '2569' }, false)).not.toContain('ประเมินซ้ำที่หน่วยบริการก่อน');
  });
});

describe('notes of รายชื่อและใบงาน (ADR-0020)', () => {
  it('counts only the defects that exist', () => {
    expect(listNotes()).not.toMatch(/ซ้ำ|ระบุหน่วยบริการไม่ได้|ไม่ทราบผล/);
    const notes = listNotes({
      quality: { ...quality, repeatedWaiting: 3, onBothLists: 2, withoutUnit: 5 },
    });
    expect(notes).toContain('บัญชีรอคัดกรองมีชื่อซ้ำ 3 รายการ และมี 2 คนที่อยู่ในทั้งสองบัญชี ยอดรวม 100 คน');
    expect(notes).toContain('ผู้ที่คัดกรองแล้ว 5 คนยังระบุหน่วยบริการไม่ได้');
  });

  it('says how age is counted and how old the registry is', () => {
    const notes = listNotes({ registry: makeRegistry() });
    expect(notes).toContain('อายุนับจากปี พ.ศ. 2569');
    expect(notes).toContain('ข้อมูลวันที่ 24 ธ.ค. 2569 เวลา 03.20 น.');
    expect(notes).toContain('ผู้สูงอายุ 5 คนยังเทียบกับฐานข้อมูลนี้ไม่ได้');
  });

  it('says that the lists name the village, and the registry where they do not', () => {
    const notes = listNotes({ registry: makeRegistry() });
    expect(notes).toContain('เพศและกลุ่มศักยภาพมาจากฐานข้อมูล อสม.');
    expect(notes).toContain('หมู่บ้านมาจากบัญชีคัดกรอง');
  });

  it('says who sees which names', () => {
    expect(listNotes()).toContain('เห็นเฉพาะรายชื่อของหน่วยบริการตนเอง');
    expect(listNotes()).toContain('ไม่มีเลขประจำตัวประชาชน');
  });

  it('says so when the registry is missing', () => {
    expect(listNotes({}, { registryStatus: 'failed' })).toContain(
      'โหลดฐานข้อมูล อสม. ไม่สำเร็จ จึงไม่ทราบเพศ กลุ่มศักยภาพ',
    );
  });
});
