import { describe, expect, it } from 'vitest';
import type { AdminAreasResponse } from '@/types/api';
import { filterUnits, getUnitAreas, listNumbers } from './unit-areas';

const unit = (code: string, name: string, tambon: string, active = true) => ({
  code,
  name,
  tambon,
  subdistrictCode: '',
  hospcode9: `GA000${code}`,
  legacy5digitCode: `0${code}`,
  serviceType: '',
  notes: '',
  active,
  villageCount: 0,
  updatedAt: '',
});
const village = (tambon: string, villageNo: number, unitCode: string, active = true) => ({
  code: `${tambon}-${villageNo}`,
  villageCode8digit: '',
  subdistrictCode: '',
  tambon,
  villageNo,
  nameTh: `บ้านตัวอย่าง ${villageNo}`,
  unitCode,
  unitName: '',
  hospcode9: '',
  isPrimaryLocation: false,
  households: 0,
  notes: '',
  active,
  updatedAt: '',
});

const units = [
  unit('6415', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านวังดิน', 'บ้านกลาง'),
  unit('6414', 'โรงพยาบาลส่งเสริมสุขภาพตำบลทุ่งน้าว', 'ทุ่งน้าว'),
  unit('6488', 'หน่วยที่ปิดแล้ว', 'บ้านกลาง', false),
  unit('00001', 'สำนักงานสาธารณสุขอำเภอสอง', 'บ้านกลาง'),
];
const data: AdminAreasResponse = {
  subdistricts: ['บ้านกลาง', 'ทุ่งน้าว'].map((nameTh, i) => ({
    code: `54060${i + 2}`,
    nameTh,
    nameEn: '',
    postalCode: '',
  })),
  units,
  villages: [
    village('บ้านกลาง', 10, '6415'),
    village('บ้านกลาง', 9, '6415'),
    village('ทุ่งน้าว', 2, '6415'),
    village('ทุ่งน้าว', 3, '6414'),
    village('ทุ่งน้าว', 7, ''),
    village('ทุ่งน้าว', 8, '6488'),
    village('ทุ่งน้าว', 9, '6414', false),
  ],
  // The Worker leaves out สสอ.สอง
  unitSummaries: units
    .slice(0, 3)
    .toReversed()
    .map((u) => ({
      unitCode: u.code,
      unitName: u.name,
      hospcode9: u.hospcode9,
      serviceType: '',
      active: u.active,
      villageCount: 0,
      tambons: [],
      villageSummary: [],
    })),
};

describe('unit areas', () => {
  const areas = getUnitAreas(data);

  it('lists the active units by tambon with their villages, and names the villages without one', () => {
    expect(
      areas.units.map((u) => [
        u.unit.code,
        u.count,
        u.tambons.map((t) => `${t.tambon} ${listNumbers(t.villages)}`),
      ]),
    ).toEqual([
      ['6415', 3, ['บ้านกลาง 9, 10', 'ทุ่งน้าว 2']],
      ['6414', 1, ['ทุ่งน้าว 3']],
    ]);
    expect(areas.villageCount).toBe(6);
    expect(areas.tambonsWithoutUnit.map((t) => `${t.tambon} ${listNumbers(t.villages)}`)).toEqual([
      'ทุ่งน้าว 7, 8',
    ]);
  });

  it('finds a unit by its name, short name, code or village, and by a tambon that it covers', () => {
    const find = (search: string, tambon = '') =>
      filterUnits(areas.units, search, tambon).map((u) => u.unit.code);
    expect(find('')).toEqual(['6415', '6414']);
    expect(find('รพ.สต.ทุ่ง')).toEqual(['6414']);
    expect(find(' ga0006415 ')).toEqual(['6415']);
    expect(find('บ้านตัวอย่าง 10')).toEqual(['6415']);
    expect(find('', 'บ้านกลาง')).toEqual(['6415']);
    expect(find('', 'ทุ่งน้าว')).toEqual(['6415', '6414']);
    expect(find('ไม่มีชื่อนี้')).toEqual([]);
  });
});
