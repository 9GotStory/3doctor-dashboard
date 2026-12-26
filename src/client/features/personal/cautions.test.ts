import { describe, expect, it } from 'vitest';
import { getCautions } from './cautions';
import { makeCompleteness } from './test-fixtures';

const cautionsOf = (changes: Partial<ReturnType<typeof makeCompleteness>['cautions']>) => {
  const data = makeCompleteness();
  return getCautions({ ...data, cautions: { ...data.cautions, ...changes } });
};

describe('getCautions', () => {
  it('counts what the reader should mind', () => {
    expect(cautionsOf({})).toEqual([
      expect.stringContaining('มีเด็กอายุต่ำกว่า 5 ปีเพียง 5 คน'),
      'ทะเบียนมีบันทึกโรคเบาหวาน 60 คน และโรคความดันโลหิตสูง 12 คน ตัวเลขนี้คือจำนวนที่บันทึกไว้ ไม่ใช่จำนวนผู้ป่วยจริง',
      'ผู้ที่ติดบ้านหรือติดเตียง 14 จาก 20 คนไม่มีบันทึกโรคประจำตัว',
      expect.stringContaining('ระหว่างร้อยละ 1.0 ถึงร้อยละ 16.7'),
      'ประชากร 204 คนไม่มีรหัสหน่วยบริการในทะเบียน ในจำนวนนี้ 200 คนเป็นประชากรทั้งหมดของ รพ.สต.บ้านหนึ่ง',
      'ผู้ที่ไม่มีรหัสหน่วยบริการ 200 คนจัดเข้าหน่วยบริการตามหมู่บ้านที่อาศัยอยู่แล้ว ส่วนอีก 4 คนยังระบุหน่วยบริการไม่ได้',
      'ประชากร 7 คนมีรหัสหน่วยบริการไม่ตรงกับหน่วยบริการที่ดูแลหมู่บ้านของตน หน้านี้จัดคนกลุ่มนี้ตามหมู่บ้าน',
      'เลขประจำตัวประชาชน 3 เลขปรากฏมากกว่า 1 รายการในทะเบียน ในจำนวนนี้ 2 เลขปรากฏในมากกว่า 1 หมู่บ้าน จึงอาจเป็นผู้ที่ย้ายที่อยู่แล้วแต่รายการเดิมยังไม่ถูกนำออก',
      expect.stringContaining('ระบบเก็บเฉพาะสถานะล่าสุด'),
    ]);
  });

  it('leaves out what has no finding', () => {
    const data = makeCompleteness();
    const cautions = getCautions({
      ...data,
      units: data.units.slice(0, 1),
      cautions: {
        ...data.cautions,
        diabetes: 0,
        hypertension: 0,
        dependentsWithoutDisease: 0,
        repeatedIds: 0,
        repeatedIdsInSeveralVillages: 0,
        codeDiffersFromVillage: 0,
        withoutUnitCode: 0,
        withoutUnitCodeResolved: 0,
      },
    });
    expect(cautions).toHaveLength(2);
  });

  it('reads well when all, none or one of them have it', () => {
    const say = (changes: Parameters<typeof cautionsOf>[0]) => cautionsOf(changes).join('\n');
    expect(say({ withoutUnitCode: 200 })).toMatch(
      /คนไม่มีรหัสหน่วยบริการในทะเบียน ซึ่งเป็นประชากรทั้งหมดของ รพ\.สต\.บ้านหนึ่ง\nผู้ที่ไม่มีรหัสหน่วยบริการทุกคนจัดเข้าหน่วยบริการตามหมู่บ้านที่อาศัยอยู่แล้ว\n/,
    );
    expect(say({ withoutUnitCodeResolved: 0 })).toContain('ยังระบุหน่วยบริการของผู้ที่ไม่มีรหัสจากหมู่บ้านไม่ได้');
    expect(say({ repeatedIdsInSeveralVillages: 0 })).toContain('มากกว่า 1 รายการในทะเบียน\n');
    expect(say({ repeatedIdsInSeveralVillages: 3 })).toContain('โดยทุกเลขปรากฏในมากกว่า 1 หมู่บ้าน');
    expect(say({ repeatedIds: 1, repeatedIdsInSeveralVillages: 1 })).toContain(
      'ในทะเบียน และปรากฏในมากกว่า 1 หมู่บ้าน',
    );
    expect(say({ hypertension: 0 })).toContain('มีบันทึกโรคเบาหวาน 60 คน ตัวเลขนี้');
  });

  it('does not call units uneven that differ a little', () => {
    const data = makeCompleteness();
    const units = [5, 9].map((aged60Dependents) => ({
      ...data.units[0]!,
      aged60: 100,
      aged60Dependents,
    }));
    expect(getCautions({ ...data, units }).join()).not.toContain('ประเมินผู้สูงอายุไม่ครบ');
  });
});
