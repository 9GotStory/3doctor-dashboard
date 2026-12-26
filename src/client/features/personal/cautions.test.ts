import { describe, expect, it } from 'vitest';
import { getCautions } from './cautions';
import { makeCompleteness } from './test-fixtures';

const cautionsOf = (changes: Partial<ReturnType<typeof makeCompleteness>['cautions']>) => {
  const data = makeCompleteness();
  return Object.fromEntries(
    getCautions({ ...data, cautions: { ...data.cautions, ...changes } }).map((c) => [
      c.title,
      c.text,
    ]),
  );
};

describe('getCautions', () => {
  it('counts what the reader should mind', () => {
    const cautions = cautionsOf({});
    expect(cautions['ทะเบียนไม่ใช่ประชากรทั้งอำเภอ']).toContain('มีเด็กอายุต่ำกว่า 5 ปีเพียง 5 คน');
    expect(cautions['โรคประจำตัว']).toBe(
      'ทะเบียนมีบันทึกโรคเบาหวาน 60 คน และโรคความดันโลหิตสูง 12 คน ตัวเลขนี้บอกเพียงว่าบันทึกไว้เท่าใด ไม่ใช่จำนวนผู้ป่วยจริง ผู้ที่ติดบ้านหรือติดเตียงในทะเบียน 14 คนจาก 20 คนไม่มีบันทึกโรคประจำตัว',
    );
    expect(cautions['การประเมินผู้สูงอายุ']).toContain('ตั้งแต่ร้อยละ 1.0 ถึงร้อยละ 16.7');
    expect(cautions['หน่วยบริการของประชากร']).toBe(
      'ประชากรในทะเบียน 204 คนไม่มีรหัสหน่วยบริการ ในจำนวนนี้ 200 คนเป็นประชากรในทะเบียนทั้งหมดของ รพ.สต.บ้านหนึ่ง หน้านี้จัด 200 คนเข้าหน่วยบริการตามหมู่บ้านที่อาศัยอยู่แล้ว ส่วนอีก 4 คนยังระบุหน่วยบริการจากหมู่บ้านไม่ได้ นอกจากนี้ ประชากรในทะเบียน 7 คนมีรหัสหน่วยบริการไม่ตรงกับหน่วยบริการที่ดูแลหมู่บ้านของตน หน้านี้จัดคนกลุ่มนี้ตามหมู่บ้าน',
    );
    expect(cautions['เลขประจำตัวประชาชนที่ซ้ำกัน']).toBe(
      'เลขประจำตัวประชาชน 3 เลขปรากฏมากกว่า 1 รายการในทะเบียน ในจำนวนนี้ 2 เลขปรากฏในมากกว่า 1 หมู่บ้าน จึงอาจเป็นผู้ที่ย้ายที่อยู่แล้วแต่รายการเดิมยังไม่ถูกนำออก',
    );
  });

  it('leaves out what has no finding', () => {
    const data = makeCompleteness();
    const titles = getCautions({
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
    }).map((caution) => caution.title);
    expect(titles).toEqual(['ทะเบียนไม่ใช่ประชากรทั้งอำเภอ', 'ความเปลี่ยนแปลงตามเวลา']);
  });

  it('puts every part alone too', () => {
    const units = (changes: Parameters<typeof cautionsOf>[0]) =>
      cautionsOf(changes)['หน่วยบริการของประชากร'];
    expect(units({ withoutUnitCode: 200, codeDiffersFromVillage: 0 })).toBe(
      'ประชากรในทะเบียน 200 คนไม่มีรหัสหน่วยบริการ ซึ่งเป็นประชากรในทะเบียนทั้งหมดของ รพ.สต.บ้านหนึ่ง หน้านี้จัดทุกคนเข้าหน่วยบริการตามหมู่บ้านที่อาศัยอยู่แล้ว',
    );
    expect(units({ withoutUnitCode: 0 })).toMatch(/^ประชากรในทะเบียน 7 คนมีรหัส/);
    const ids = (changes: Parameters<typeof cautionsOf>[0]) =>
      cautionsOf(changes)['เลขประจำตัวประชาชนที่ซ้ำกัน'];
    expect(ids({ repeatedIdsInSeveralVillages: 0 })).toMatch(/ในทะเบียน$/);
    expect(ids({ repeatedIdsInSeveralVillages: 3 })).toContain('โดยทุกเลขปรากฏในมากกว่า 1 หมู่บ้าน');
    expect(cautionsOf({ dependentsWithoutDisease: 20 })['โรคประจำตัว']).toContain(
      'ผู้ที่ติดบ้านหรือติดเตียงในทะเบียนทั้ง 20 คนไม่มีบันทึก',
    );
  });

  it('reads well with one of something, and names no disease without a record', () => {
    expect(cautionsOf({ hypertension: 0 })['โรคประจำตัว']).toMatch(
      /^ทะเบียนมีบันทึกโรคเบาหวาน 60 คน ตัวเลขนี้/,
    );
    expect(cautionsOf({ dependents: 1, dependentsWithoutDisease: 1 })['โรคประจำตัว']).toContain(
      'ติดเตียงในทะเบียน 1 คนไม่มี',
    );
    const data = makeCompleteness();
    const text = getCautions({
      ...data,
      units: [],
      cautions: { ...data.cautions, withoutUnitCode: 1, withoutUnitCodeResolved: 1 },
    }).find((c) => c.title === 'หน่วยบริการของประชากร')?.text;
    expect(text).toMatch(/^ประชากรในทะเบียน 1 คนไม่มีรหัสหน่วยบริการ หน้านี้จัดคนนี้เข้า/);
  });

  it('does not call units uneven that differ a little', () => {
    const data = makeCompleteness();
    const units = [5, 9].map((aged60Dependents) => ({
      ...data.units[0]!,
      aged60: 100,
      aged60Dependents,
    }));
    const titles = getCautions({ ...data, units }).map((c) => c.title);
    expect(titles).not.toContain('การประเมินผู้สูงอายุ');
  });
});
