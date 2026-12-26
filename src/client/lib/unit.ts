import type { DashboardUnitOption } from '@/types/api';

/**
 * The units of the chosen tambons, and those already chosen. Without a tambon, all of them. A
 * tambon that only screened rows name belongs to no unit (ADR-0023), so it narrows nothing.
 */
export function narrowUnits(
  options: readonly DashboardUnitOption[],
  tambons: readonly string[],
  units: readonly string[],
): DashboardUnitOption[] {
  const covers = (unit: DashboardUnitOption) =>
    [unit.tambon, ...unit.coveredTambons].some((tambon) => tambons.includes(tambon));
  if (!options.some(covers)) return [...options];
  return options.filter((unit) => units.includes(unit.code) || covers(unit));
}

/**
 * Presentation-only service-unit name formatter.
 * Keeps the original value as the data key; this function is only for chart labels.
 */
export function formatUnitName(name: string): string {
  const n = String(name ?? '').trim();
  if (!n) return '—';
  if (n === 'โรงพยาบาลสอง') return 'รพ.สอง';
  if (n.includes('สถานบริการสาธารณสุขชุมชน')) {
    return n.replace('สถานบริการสาธารณสุขชุมชน', 'สสช.').trim();
  }
  if (n.includes('สำนักงานสาธารณสุขอำเภอ')) {
    return n.replace('สำนักงานสาธารณสุขอำเภอ', 'สสอ.').trim();
  }
  if (n.includes('โรงพยาบาลส่งเสริมสุขภาพตำบล')) {
    return n.replace('โรงพยาบาลส่งเสริมสุขภาพตำบล', 'รพ.สต.').trim();
  }
  return n;
}
