import { describe, expect, it } from 'vitest';
import {
  describeFields,
  describeMissing,
  getCautions,
  getFieldShares,
  getMissingRows,
} from './completeness';
import { makeCompleteness, makeFields } from './test-fixtures';

const cautionsOf = (changes: Partial<ReturnType<typeof makeCompleteness>['cautions']>) => {
  const data = makeCompleteness();
  return Object.fromEntries(
    getCautions({ ...data, cautions: { ...data.cautions, ...changes } }).map((c) => [
      c.title,
      c.text,
    ]),
  );
};

describe('getFieldShares', () => {
  it('starts with the most complete field and leaves out the homes with an อสค. member', () => {
    expect(getFieldShares(makeCompleteness()).map((field) => field.code)).toEqual([
      'doctor3',
      'doctor1',
      'group65Up',
      'unitCode',
      'doctor2',
      'group60To64',
      'disease',
      'phone',
    ]);
  });

  it('gives no share of a few people, and no row when nobody should have the field', () => {
    const district = makeFields(1000, { group60To64: [1, 9], group65Up: [0, 0] });
    const shares = getFieldShares(makeCompleteness({ district }));
    expect(shares.at(-1)).toMatchObject({ code: 'group60To64', percent: null, recorded: 1 });
    expect(shares.some((field) => field.code === 'group65Up')).toBe(false);
  });
});

describe('describeFields', () => {
  it('names both ends, and says what the figures of disease and phone are worth', () => {
    expect(describeFields(makeCompleteness())).toBe(
      'ช่องที่มีข้อมูลครบมากที่สุดคือหมอคนที่ 3 (รพ.) ซึ่งมีข้อมูลร้อยละ 100.0 ส่วนช่องที่ขาดข้อมูลมากที่สุดคือเบอร์โทรศัพท์ที่ใช้ได้ ซึ่งมีข้อมูลเพียงร้อยละ 6.6 ประชากรในทะเบียนร้อยละ 91.0 ไม่มีบันทึกโรคประจำตัว ตัวเลขโรคในทะเบียนนี้จึงใช้บอกความชุกของโรคไม่ได้ เบอร์โทรศัพท์มีบันทึกไว้ 120 คน แต่ใช้ได้เพียง 66 คน',
    );
  });

  it('names every field with the same share', () => {
    const district = makeFields(1000, { phone: [0, 1000], disease: [0, 1000] });
    const text = describeFields(makeCompleteness({ district }));
    expect(text).toContain('มากที่สุดคือเบอร์โทรศัพท์ที่ใช้ได้ และโรคประจำตัว ซึ่งมีข้อมูลเพียงร้อยละ 0.0');
    expect(text).toContain('แต่ไม่มีเบอร์ที่ใช้ได้');
  });

  it('gives no share of a registry with a few people', () => {
    const district = makeFields(5, { disease: [1, 5], phone: [5, 5] });
    const { cautions } = makeCompleteness();
    expect(
      describeFields(
        makeCompleteness({ people: 5, district, cautions: { ...cautions, phonesOnRecord: 5 } }),
      ),
    ).toBe(
      'ทะเบียนมีคนน้อยเกินกว่าจะบอกความครบถ้วนเป็นร้อยละ ประชากรในทะเบียน 4 คน ไม่มีบันทึกโรคประจำตัว ตัวเลขโรคในทะเบียนนี้จึงใช้บอกความชุกของโรคไม่ได้',
    );
  });
});

describe('getMissingRows', () => {
  const rows = getMissingRows(makeCompleteness());

  it('puts the unit that lacks most first, then a small unit, then people without a unit', () => {
    expect(rows.map((row) => row.name)).toEqual([
      'รพ.สอง',
      'รพ.สต.บ้านหนึ่ง',
      'สสช.บ้านสี่',
      'ยังระบุหน่วยบริการไม่ได้',
    ]);
  });

  it('opens the list only where the API has the filter and somebody to list', () => {
    const filters = (row: number) =>
      Object.fromEntries(rows[row]!.cells.map((cell) => [cell.column.field, cell.filters]));
    const place = { hospcode: 'GA3', detailState: 'synced' };
    expect(filters(0)).toEqual({
      unitCode: null,
      doctor2: { ...place, doctorGap: 'missing_doctor2' },
      doctor3: null,
      group60To64: { ...place, elderlyGroup: 'aged60_without_group', ageBand: '60-64' },
      phone: { ...place, noPhone: '1' },
      homesWithOsk: null,
      disease: null,
    });
    expect(filters(1).unitCode).toEqual({
      hospcode: 'GA1',
      detailState: 'synced',
      noHospcode: '1',
    });
  });

  it('gives each field its own base, and no share of a few', () => {
    const cells = Object.fromEntries(rows[1]!.cells.map((cell) => [cell.column.field, cell]));
    expect(cells.group60To64).toMatchObject({ missing: 3, base: 8, percent: null });
    expect(cells.homesWithOsk).toMatchObject({ missing: 8, base: 88 });
  });
});

describe('describeMissing', () => {
  it('names the fields that some units record for nearly everybody and others for hardly anybody', () => {
    expect(describeMissing(getMissingRows(makeCompleteness()))).toBe(
      'การบันทึกรหัสหน่วยบริการต่างกันมากในแต่ละหน่วยบริการ บางแห่งบันทึกครบเกือบทุกคน ขณะที่บางแห่งแทบไม่ได้บันทึก ตารางนี้ใช้ดูได้ว่าแต่ละหน่วยบริการยังขาดข้อมูลช่องใดในระบบ 3 หมอ',
    );
  });

  it('does not say so of even units, or of homes without an อสค. member', () => {
    const { units } = makeCompleteness();
    const even = units.map((unit) => ({
      ...unit,
      fields: { ...unit.fields, unitCode: unit.fields.doctor1 },
    }));
    expect(describeMissing(getMissingRows(makeCompleteness({ units: even })))).toMatch(/^ตารางนี้/);
  });
});

describe('getCautions', () => {
  it('counts what the reader should mind', () => {
    const cautions = cautionsOf({});
    expect(cautions['ทะเบียนไม่ใช่ประชากรทั้งอำเภอ']).toContain('มีเด็กอายุต่ำกว่า 5 ปีเพียง 5 คน');
    expect(cautions['โรคประจำตัว']).toBe(
      'ทะเบียนมีบันทึกโรคเบาหวาน 60 คน และโรคความดันโลหิตสูง 12 คน ตัวเลขนี้บอกเพียงว่าบันทึกไว้เท่าใด ไม่ใช่จำนวนผู้ป่วยจริง ผู้ที่ติดบ้านหรือติดเตียง 14 คนจาก 20 คนไม่มีบันทึกโรคประจำตัว',
    );
    expect(cautions['การประเมินผู้สูงอายุ']).toContain('ตั้งแต่ร้อยละ 1.0 ถึงร้อยละ 16.7');
    expect(cautions['หน่วยบริการของประชากร']).toBe(
      'ประชากร 204 คนไม่มีรหัสหน่วยบริการในทะเบียน ในจำนวนนี้ 200 คนเป็นประชากรทั้งหมดของ รพ.สต.บ้านหนึ่ง หน้านี้จัด 200 คนเข้าหน่วยบริการตามหมู่บ้านที่อาศัยอยู่แล้ว ส่วนอีก 4 คนยังระบุหน่วยบริการจากหมู่บ้านไม่ได้ นอกจากนี้ ประชากร 7 คนมีรหัสหน่วยบริการไม่ตรงกับหน่วยบริการที่ดูแลหมู่บ้านของตน หน้านี้จัดคนกลุ่มนี้ตามหมู่บ้าน',
    );
    expect(cautions['เลขประจำตัวประชาชนที่ซ้ำกัน']).toBe(
      'เลขประจำตัวประชาชน 3 เลขปรากฏมากกว่า 1 รายการในทะเบียน ในจำนวนนี้ 2 เลขปรากฏในหลายหมู่บ้าน จึงอาจเป็นผู้ที่ย้ายที่อยู่แล้วแต่รายการเดิมยังไม่ถูกนำออก',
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
      'ประชากร 200 คนไม่มีรหัสหน่วยบริการในทะเบียน ซึ่งเป็นประชากรทั้งหมดของ รพ.สต.บ้านหนึ่ง หน้านี้จัดทุกคนเข้าหน่วยบริการตามหมู่บ้านที่อาศัยอยู่แล้ว',
    );
    expect(units({ withoutUnitCode: 0 })).toMatch(/^ประชากร 7 คนมีรหัส/);
    const ids = (changes: Parameters<typeof cautionsOf>[0]) =>
      cautionsOf(changes)['เลขประจำตัวประชาชนที่ซ้ำกัน'];
    expect(ids({ repeatedIdsInSeveralVillages: 0 })).toMatch(/ในทะเบียน$/);
    expect(ids({ repeatedIdsInSeveralVillages: 3 })).toContain('โดยทุกเลขปรากฏในหลายหมู่บ้าน');
    expect(cautionsOf({ dependentsWithoutDisease: 20 })['โรคประจำตัว']).toContain(
      'ผู้ที่ติดบ้านหรือติดเตียงทั้ง 20 คนไม่มีบันทึก',
    );
  });
});
