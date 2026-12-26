import { formatUnitName } from '@/lib/unit';
import type { AdminAreasResponse, AdminUnitItem, AdminVillageItem } from '@/types/api';

interface TambonVillages {
  tambon: string;
  villages: AdminVillageItem[];
}

export interface UnitArea {
  unit: AdminUnitItem;
  count: number;
  tambons: TambonVillages[];
}

function groupByTambon(villages: readonly AdminVillageItem[]): TambonVillages[] {
  return [...new Set(villages.map((v) => v.tambon))].map((tambon) => ({
    tambon,
    villages: villages
      .filter((v) => v.tambon === tambon)
      .toSorted((a, b) => a.villageNo - b.villageNo),
  }));
}

/** What thaiphc has now, by tambon: units and villages that were switched off are left out. */
export function getUnitAreas(data: AdminAreasResponse): {
  units: UnitArea[];
  villageCount: number;
  tambonsWithoutUnit: TambonVillages[];
} {
  const villages = data.villages.filter((v) => v.active);
  const unitByCode = new Map(data.units.map((u) => [u.code, u]));
  // The summaries leave out สสอ.สอง
  const order = data.subdistricts.map((sd) => sd.nameTh);
  const units = data.unitSummaries.flatMap(({ unitCode, active }) => {
    const unit = unitByCode.get(unitCode);
    if (!unit || !active) return [];
    const own = villages.filter((v) => v.unitCode === unitCode);
    return [{ unit, count: own.length, tambons: groupByTambon(own) }];
  });
  units.sort(
    (a, b) =>
      order.indexOf(a.unit.tambon) - order.indexOf(b.unit.tambon) ||
      a.unit.name.localeCompare(b.unit.name, 'th'),
  );
  const listed = new Set(units.map(({ unit }) => unit.code));
  return {
    units,
    villageCount: villages.length,
    tambonsWithoutUnit: groupByTambon(villages.filter((v) => !listed.has(v.unitCode))),
  };
}

/** A unit matches by its own name and codes, or by one of its villages. */
export function filterUnits(
  units: readonly UnitArea[],
  search: string,
  tambon: string,
): UnitArea[] {
  const text = search.trim().toLowerCase();
  return units.filter(({ unit, tambons }) => {
    if (tambon && unit.tambon !== tambon && !tambons.some((t) => t.tambon === tambon)) return false;
    const names = [
      unit.name,
      formatUnitName(unit.name),
      unit.code,
      unit.hospcode9,
      ...tambons.flatMap((t) => t.villages.flatMap((v) => [v.nameTh, v.code, v.villageCode8digit])),
    ];
    return names.some((name) => name.toLowerCase().includes(text));
  });
}

export const listNumbers = (villages: readonly AdminVillageItem[]) =>
  villages.map((v) => v.villageNo).join(', ');
