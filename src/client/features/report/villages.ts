import { joinThaiList } from '@/features/overview/format';

export const UNKNOWN_VILLAGE = 'unknown';
export const UNKNOWN_VILLAGE_NAME = 'ยังระบุหมู่บ้านไม่ได้';

export interface Village {
  tambon: string;
  villageNo: number;
  villageName: string;
}

export const getVillageCode = (village: Village) => `${village.tambon}|${village.villageNo}`;

/** Village numbers repeat from one tambon to the next, so a unit in several names the tambon too. */
export const formatVillageName = (village: Village, inManyTambons: boolean) =>
  `หมู่ที่ ${village.villageNo} ${village.villageName}${inManyTambons ? ` ต.${village.tambon}` : ''}`;

export const areInManyTambons = (villages: readonly Village[]) =>
  new Set(villages.map((v) => v.tambon)).size > 1;

/** Most อสม. who have not started first; those without a known village last. */
export const sortVillageGroups = <
  T extends { code: string; villageNo: number; stages: { notStarted: number } },
>(
  groups: readonly T[],
): T[] =>
  groups.toSorted(
    (a, b) =>
      Number(a.code === UNKNOWN_VILLAGE) - Number(b.code === UNKNOWN_VILLAGE) ||
      b.stages.notStarted - a.stages.notStarted ||
      a.villageNo - b.villageNo ||
      a.code.localeCompare(b.code, 'th'),
  );

/** Up to three names, or how many there are. */
export const listVillages = (names: readonly string[]) =>
  names.length > 3 ? `หมู่บ้าน ${names.length} แห่ง` : joinThaiList(names);
