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
  topVillage: string | null,
): string[] {
  if (row.elderlyCoveragePercent === null) return [];
  if (row.elderlyWait === 0) return ['คัดกรองผู้สูงอายุครบทุกคนแล้ว'];
  const rank = rows.filter((other) => other.elderlyWait > row.elderlyWait).length + 1;
  return [
    [
      `มีผู้สูงอายุที่รอคัดกรอง ${formatCount(row.elderlyWait)} คน`,
      ...(rows.length > 1 ? [`มากเป็นอันดับ ${rank} จาก ${rows.length} หน่วยบริการ`] : []),
      ...(topVillage ? [`หมู่บ้านที่มีผู้รอมากที่สุดคือ${topVillage}`] : []),
    ].join(' '),
  ];
}

function ncdsPoint({ ncdsDone, ncdsTotal }: DashboardOverviewUnitRow): string[] {
  if (ncdsTotal === 0) return [];
  const none = NCDS_ITEM_LABELS.filter((_, i) => !ncdsDone[i]);
  if (none.length === NCDS_ITEM_LABELS.length) return ['ยังไม่มีผลงาน NCDs ทั้ง 6 บทบาท'];
  if (none.length > 1) {
    return [`ยังไม่มีผลงาน NCDs ใน ${none.length} บทบาท ได้แก่ ${joinThaiList(none)}`];
  }
  if (none.length === 1) return [`ยังไม่มีผลงาน NCDs ในบทบาท “${none[0]}”`];
  const least = Math.min(...ncdsDone);
  if (least === ncdsTotal) return ['อสม. ทุกคนทำ NCDs ครบทั้ง 6 บทบาทแล้ว'];
  return [
    `บทบาท NCDs ที่มีผู้ทำน้อยที่สุดคือ “${NCDS_ITEM_LABELS[ncdsDone.indexOf(least)]}” มี อสม. ทำแล้ว ${formatCount(least)} จาก ${formatCount(ncdsTotal)} คน`,
  ];
}

function carbPoint({ carbDone, carbTotal }: DashboardOverviewUnitRow): string[] {
  if (carbTotal === 0) return [];
  const inviting = carbDone[INVITE_CITIZENS] ?? 0;
  return [
    inviting === 0
      ? 'ยังไม่มี อสม. คนใดชวนประชาชนนับคาร์บ'
      : `มี อสม. ชวนประชาชนนับคาร์บแล้ว ${formatCount(inviting)} จาก ${formatCount(carbTotal)} คน`,
  ];
}

/** What to raise with a unit, stated from its figures. A job without data says nothing. */
export function buildTalkingPoints(
  row: DashboardOverviewUnitRow,
  rows: readonly DashboardOverviewUnitRow[],
  waitVillages: readonly WaitVillage[],
): string[] {
  const top = waitVillages.find((v) => v.villageNo !== null);
  const topVillage = top
    ? `${formatVillage(top, row.coveredTambons.length > 1)} จำนวน ${formatCount(top.count)} คน`
    : null;
  return [...elderlyPoint(row, rows, topVillage), ...ncdsPoint(row), ...carbPoint(row)];
}
