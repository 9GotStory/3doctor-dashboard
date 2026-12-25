import { formatCount } from '@/features/overview/format';

/** Known before the chart loads, so its placeholder takes the same room. */
export const COVERAGE_ROW_HEIGHT = 38;

/** อสม. whose work reached one range of shares of the people in their care. */
export interface CoverageBand {
  name: string;
  volunteers: number;
}

/** Quarters of the people in care, then everyone and more. */
export const SHARE_BANDS = [
  'น้อยกว่าร้อยละ 25',
  'ร้อยละ 25 ถึง 49',
  'ร้อยละ 50 ถึง 74',
  'ร้อยละ 75 ถึง 99',
  'ร้อยละ 100 ขึ้นไป',
] as const;

/** `shares` has one count per entry of `SHARE_BANDS`. `verb` is what the อสม. do, such as คัดกรอง. */
export function describeShares(
  shares: readonly number[],
  verb: 'คัดกรอง' | 'นับคาร์บให้',
  isRunning: boolean,
): string {
  const sum = (counts: readonly number[]) => counts.reduce((a, b) => a + b, 0);
  const all = sum(shares);
  const yet = isRunning ? 'ยัง' : '';
  if (all === 0) return `ในกลุ่ม อสม. ที่มีข้อมูลให้เทียบ ${yet}ไม่มีผู้ใด${verb}ประชาชน`;
  const half = sum(shares.slice(2));
  const done = `ที่${verb}ประชาชน${isRunning ? 'แล้ว' : ''}และมีข้อมูลให้เทียบ`;
  const got = `${verb === 'คัดกรอง' ? verb : 'นับ'}ได้`;
  const inCare = 'ครึ่งหนึ่งของจำนวนผู้ที่อยู่ในความดูแล';
  const reach = `${got}ตั้งแต่${inCare}`;
  if (all === 1) return `อสม. 1 คน${done} ${half === 1 ? reach : `${yet}${got}ไม่ถึง${inCare}`}`;
  const lead = `ในกลุ่ม อสม. ${done} ${formatCount(all)} คน`;
  if (half === 0) return `${lead} ${yet}ไม่มีผู้ใด${reach}`;
  return half === all ? `${lead} ทุกคน${reach}` : `${lead} มี ${formatCount(half)} คนที่${reach}`;
}
