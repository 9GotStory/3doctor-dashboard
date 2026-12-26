import { describe, expect, it } from 'vitest';
import type { DashboardUnitOption } from '@/types/api';
import { narrowUnits } from './unit';

const unit = (code: string, tambon: string, coveredTambons = [tambon]): DashboardUnitOption => ({
  code,
  name: `รพ.สต.ตัวอย่าง ${code}`,
  tambon,
  coveredTambons,
  villageCount: 1,
});
const OPTIONS = [
  unit('1', 'บ้านกลาง'),
  unit('2', 'บ้านหนุน', ['บ้านหนุน', 'บ้านกลาง']),
  unit('3', 'เตาปูน'),
];
const narrow = (tambons: string[], units: string[] = []) =>
  narrowUnits(OPTIONS, tambons, units).map((u) => u.code);

describe('narrowUnits', () => {
  it('keeps the units of the chosen tambons and those already chosen', () => {
    expect(narrow([])).toEqual(['1', '2', '3']);
    expect(narrow(['บ้านกลาง'])).toEqual(['1', '2']);
    expect(narrow(['บ้านกลาง'], ['3'])).toEqual(['1', '2', '3']);
  });

  it('keeps every unit when the chosen tambon belongs to none of them', () => {
    expect(narrow(['ห้วยหม้าย'])).toEqual(['1', '2', '3']);
  });
});
