import type { PersonalTotalsResponse } from '@shared/index';
import {
  buildPersonalWhere,
  type PersonalFilterContext,
  type PersonalListFilters,
} from './personal-filters';
import { RegistryUnits, SQL_VILLAGE_NO, type RegistryPlace } from './personal-units';

export type PlaceRow = RegistryPlace & { cnt: number };

/** People of `personal_records pr` per place, for `countPlaces`. */
export const placesSql = (whereSql: string) => `
  SELECT pr.tambon, ${SQL_VILLAGE_NO} AS village_no, pr.hospcode, COUNT(*) AS cnt
  FROM personal_records pr
  ${whereSql}
  GROUP BY 1, 2, 3`;

/** Adds up places by the service unit and the village of their people. */
export function countPlaces(
  units: RegistryUnits,
  rows: readonly PlaceRow[],
): Omit<PersonalTotalsResponse, 'total'> {
  const byUnit = new Map<string, PersonalTotalsResponse['hospcodes'][number]>();
  const byVillage = new Map<string, PersonalTotalsResponse['villages'][number]>();
  let unassignedHospcodeCount = 0;
  for (const row of rows) {
    const unit = units.resolve(row);
    if (unit) {
      const option = byUnit.get(unit.key) ?? { hospcode: unit.key, unitName: unit.name, count: 0 };
      option.count += row.cnt;
      byUnit.set(unit.key, option);
    } else {
      unassignedHospcodeCount += row.cnt;
    }
    const unitKey = unit?.key ?? '';
    const key = JSON.stringify([unitKey, row.tambon, row.village_no]);
    const village = byVillage.get(key) ?? {
      tambon: row.tambon,
      villageNo: row.village_no,
      villageName: units.villageOf(row.tambon, row.village_no)?.name_th ?? '',
      unitKey,
      count: 0,
    };
    village.count += row.cnt;
    byVillage.set(key, village);
  }
  return {
    hospcodes: [...byUnit.values()].sort(
      (a, b) => b.count - a.count || a.hospcode.localeCompare(b.hospcode),
    ),
    unassignedHospcodeCount,
    villages: [...byVillage.values()].sort(
      (a, b) => a.tambon.localeCompare(b.tambon, 'th') || a.villageNo - b.villageNo,
    ),
  };
}

/** Totals of the list for the same filters: `GET /api/personal/totals`. */
export async function queryPersonalTotals(
  db: D1Database,
  filters: PersonalListFilters,
  context: Omit<PersonalFilterContext, 'units'>,
): Promise<PersonalTotalsResponse> {
  const units = await RegistryUnits.load(db);
  const { sql, params } = await buildPersonalWhere(db, filters, { ...context, units });
  const { results } = await db
    .prepare(placesSql(sql))
    .bind(...params)
    .all<PlaceRow>();
  return {
    total: results.reduce((total, row) => total + row.cnt, 0),
    ...countPlaces(units, results),
  };
}
