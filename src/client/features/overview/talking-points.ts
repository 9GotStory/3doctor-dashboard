import type { DashboardOverviewUnitRow, DashboardUnitDetailResponse } from '@/types/api';
import { formatCount, joinThaiList } from './format';
import { INVITE_CITIZENS, NCDS_ITEM_LABELS } from './roster';

export type WaitVillage = DashboardUnitDetailResponse['waitVillages'][number];

/** `หมู่ 9 บ้านวังดิน`, with the tambon in front when the unit covers more than one. */
export function formatVillage(village: WaitVillage, withTambon: boolean): string {
  const place =
    village.villageNo === null
      ? 'ไม่ระบุหมู่บ้าน'
      : `หมู่ ${village.villageNo} ${village.villageName}`.trim();
  return withTambon && village.tambon ? `ต.${village.tambon} ${place}` : place;
}

function elderlyPoint(
  row: DashboardOverviewUnitRow,
  rows: readonly DashboardOverviewUnitRow[],
): string[] {
  if (row.elderlyCoveragePercent === null) return [];
  if (row.elderlyWait === 0) return ['คัดกรองผู้สูงอายุครบทุกคนแล้ว'];
  const ranked = rows.filter((other) => other.elderlyCoveragePercent !== null);
  const rank = ranked.filter((other) => other.elderlyWait > row.elderlyWait).length + 1;
  return [
    `ผู้สูงอายุรอคัดกรอง ${formatCount(row.elderlyWait)} คน${
      ranked.length > 1 ? ` มากเป็นอันดับ ${rank} จาก ${ranked.length} แห่ง` : ''
    }`,
  ];
}

function ncdsPoint({ ncdsDone, ncdsTotal }: DashboardOverviewUnitRow): string[] {
  if (ncdsTotal === 0) return [];
  const all = NCDS_ITEM_LABELS.length;
  const none = NCDS_ITEM_LABELS.filter((_, i) => !ncdsDone[i]);
  if (none.length === all) return [`ยังไม่มีผลงาน NCDs ทั้ง ${all} บทบาท`];
  if (none.length > 1) {
    return [`ยังไม่มีผลงาน NCDs ${none.length} บทบาท ได้แก่ ${joinThaiList(none)}`];
  }
  if (none.length === 1) return [`ยังไม่มีผลงาน NCDs ในบทบาท “${none[0]}”`];
  const least = Math.min(...ncdsDone);
  if (least === ncdsTotal) return [`อสม. ทุกคนทำ NCDs ครบทั้ง ${all} บทบาทแล้ว`];
  const figures = `${formatCount(least)} จาก ${formatCount(ncdsTotal)} คน`;
  const leastDone = NCDS_ITEM_LABELS.filter((_, i) => ncdsDone[i] === least).map((n) => `“${n}”`);
  if (leastDone.length === all) {
    return [`อสม. ทำ NCDs ทั้ง ${all} บทบาทเท่ากัน บทบาทละ ${figures}`];
  }
  return [
    `บทบาท NCDs ที่ทำน้อยที่สุดคือ ${joinThaiList(leastDone)} ${leastDone.length > 1 ? 'บทบาทละ ' : ''}${figures}`,
  ];
}

function carbPoint({ carbDone, carbTotal }: DashboardOverviewUnitRow): string[] {
  if (carbTotal === 0) return [];
  const inviting = carbDone[INVITE_CITIZENS] ?? 0;
  return [
    inviting === 0
      ? 'ยังไม่มี อสม. ที่ชวนประชาชนนับคาร์บ'
      : `อสม. ชวนประชาชนนับคาร์บแล้ว ${formatCount(inviting)} จาก ${formatCount(carbTotal)} คน`,
  ];
}

/** What to raise with a unit, stated from its figures. A job without data says nothing. */
export const buildTalkingPoints = (
  row: DashboardOverviewUnitRow,
  rows: readonly DashboardOverviewUnitRow[],
): string[] => [...elderlyPoint(row, rows), ...ncdsPoint(row), ...carbPoint(row)];
