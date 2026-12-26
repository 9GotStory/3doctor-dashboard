import { describe, expect, it } from 'vitest';
import {
  buildCompletenessNotes,
  buildDoctorsNotes,
  buildListNotes,
  buildPopulationNotes,
  buildVulnerableNotes,
} from './notes';
import {
  makeCompleteness,
  makeCounts,
  makeDoctors,
  makePopulation,
  makeVulnerable,
} from './test-fixtures';

const hasAll = (notes: readonly string[], texts: readonly string[]) => {
  const all = notes.join('\n');
  for (const text of texts) expect(all).toContain(text);
};

describe('the notes of /personal (#162)', () => {
  it('say on every tab what the registry is', () => {
    for (const notes of [
      buildVulnerableNotes(makeVulnerable()),
      buildPopulationNotes(makePopulation()),
      buildDoctorsNotes(makeDoctors()),
      buildCompletenessNotes(makeCompleteness()),
      buildListNotes(2569),
    ]) {
      hasAll(notes, ['ไม่ใช่ประชากรทั้งอำเภอ', 'อายุนับจากปี พ.ศ. 2569', 'ให้แก้ไขในระบบ 3 หมอ']);
      expect(new Set(notes).size).toBe(notes.length);
    }
  });

  it('hold the cautions of กลุ่มเปราะบาง', () => {
    hasAll(buildVulnerableNotes(makeVulnerable()), [
      'อาจมีญาติที่ไม่ได้อยู่ในทะเบียน จึงควรตรวจสอบก่อนใช้',
      'ไม่รวมผู้สูงอายุ 50 คน',
      'มีบ้าน 35 หลังที่ผู้สูงอายุอยู่กับเด็ก',
      'หน่วยบริการ 2 แห่งแทบไม่มีบันทึก อสค. ซึ่งอาจเป็นเพราะยังไม่ได้บันทึก',
      'อาจยังประเมินผู้สูงอายุไม่ครบ',
      'ความชุกของโรคไม่ได้',
      'เลข 10 หลักที่ขึ้นต้นด้วย 0',
      'ติดบ้านหรือติดเตียงนับเฉพาะอายุ 60 ปีขึ้นไป',
      'ไฟล์ Excel มีเฉพาะยอดรวม',
    ]);
  });

  it('hold the cautions of ประชากรในทะเบียน', () => {
    hasAll(buildPopulationNotes(makePopulation()), [
      'เด็กเล็กส่วนใหญ่น่าจะยังไม่มีชื่อในทะเบียน',
      'ไม่ควรเทียบจำนวนประชากรระหว่างหน่วยบริการ',
      'น่าจะเกิดจากการขึ้นทะเบียนที่ไม่เท่ากัน',
      '50 จาก 60 คนมีอายุ 60 ถึง 64 ปี',
      'อาจเป็นผู้พิการหรือผู้ป่วยที่ต้องการการดูแล',
    ]);
  });

  it('hold the cautions of 3 หมอและ อสม.', () => {
    hasAll(buildDoctorsNotes(makeDoctors()), [
      'มากกว่าแก้ทีละคน',
      'ไม่ได้ใช้ประเมิน อสม.',
      'อสม. 3 คนดูแลผู้ที่ติดบ้านหรือติดเตียงตั้งแต่ 2 คนขึ้นไป',
      'ไม่ได้ส่งวันเกิดของ อสม. มา',
      'ไม่ทราบอายุของ อสม. 8 คน',
      'บ้านเลขที่และหมู่ที่ไม่ซ้ำกัน',
      'ตั้งแต่ 500 คนขึ้นไป',
      'จึงควรตรวจสอบกับหน่วยบริการ',
    ]);
  });

  it('hold the cautions of ความครบถ้วน', () => {
    hasAll(buildCompletenessNotes(makeCompleteness()), [
      'เด็กเล็กส่วนใหญ่',
      'ไม่ใช่จำนวนผู้ป่วยจริง',
      'ความชุกของโรคไม่ได้',
      'ประชากร 204 คนไม่มีรหัสหน่วยบริการ',
      'เลขประจำตัวประชาชน 3 เลข',
      'ระบบเก็บเฉพาะสถานะล่าสุด',
      'มีเบอร์โทรศัพท์ในทะเบียน แต่ใช้ได้เพียง 66 คน',
      'การบันทึกรหัสหน่วยบริการต่างกันมาก',
      'อสค. คิดจากจำนวนบ้าน',
      'อาจไม่มี อสค. จริงหรือยังไม่ได้บันทึก',
      'เครื่องหมาย –',
    ]);
  });

  it('say of the list that the ID is masked and what the unit and the file are', () => {
    hasAll(buildListNotes(2569), [
      'เลขประจำตัวประชาชนบางส่วน',
      '“จัดตามหมู่บ้าน”',
      '“อยู่คนเดียว”',
      'ไฟล์สรุปยอด',
    ]);
  });

  it('leave out what has no case', () => {
    const notes = buildVulnerableNotes(
      makeVulnerable({
        district: makeCounts({ people: 50 }),
        units: [],
        unitsWithFewOsk: 0,
        aged60Living: { alone: 0, onlyAged60: 0, withOthers: 0, unknown: 0 },
        aged60HomesWithChildrenOnly: 0,
      }),
    ).join();
    expect(notes).not.toMatch(/แทบไม่มีบันทึก|ไม่รวมผู้สูงอายุ|มีบ้าน 0|ประเมินผู้สูงอายุ/);
  });
});
