import { describe, expect, it } from 'vitest';
import { describeUneven, getFieldShares, getMissingRows } from './completeness';
import { makeCompleteness, makeFields } from './test-fixtures';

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

  it('does not rank a unit by its homes without an อสค. member', () => {
    const [unit] = makeCompleteness().units;
    const units = [
      { ...unit!, key: 'homes', fields: makeFields(791, { homesWithOsk: [0, 300] }) },
      { ...unit!, key: 'doctors', fields: makeFields(791, { doctor2: [600, 791] }) },
    ];
    expect(getMissingRows(makeCompleteness({ units })).map((row) => row.code)).toEqual([
      'doctors',
      'homes',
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

describe('describeUneven', () => {
  it('names the fields that some units record for nearly everybody and others for hardly anybody', () => {
    expect(describeUneven(getMissingRows(makeCompleteness()))).toBe(
      'การบันทึกรหัสหน่วยบริการต่างกันมากในแต่ละหน่วยบริการ บางแห่งบันทึกครบเกือบทุกคน แต่บางแห่งแทบไม่ได้บันทึก',
    );
  });

  it('leaves a space after a doctor number', () => {
    const units = [300, 0].map((recorded, i) => ({
      ...makeCompleteness().units[0]!,
      key: `GA${i}`,
      people: 300,
      fields: makeFields(300, { doctor2: [recorded, 300], doctor3: [recorded, 300] }),
    }));
    expect(describeUneven(getMissingRows(makeCompleteness({ units })))).toContain(
      'การบันทึกหมอคนที่ 2 และหมอคนที่ 3 ต่างกันมาก',
    );
  });

  it('does not say so of even units, or of homes without an อสค. member', () => {
    const { units } = makeCompleteness();
    const even = units.map((unit) => ({
      ...unit,
      fields: { ...unit.fields, unitCode: unit.fields.doctor1 },
    }));
    expect(describeUneven(getMissingRows(makeCompleteness({ units: even })))).toBe('');
  });
});
