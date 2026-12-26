import { UNASSIGNED_HOSPCODE_FILTER } from '@shared/index';
import { SQL_NOT_OFFICE } from '../services/unit-resolution';

/** หมู่ of a registry row `pr` as a number: the source writes `01` and `1`. 0 when it has none. */
export const SQL_VILLAGE_NO = 'CAST(pr.moo AS INTEGER)';

const SQL_VILLAGE = `(pr.tambon, ${SQL_VILLAGE_NO})`;

/** Villages that a working service unit looks after. The district office is not one (#79). */
const VILLAGES_WITH_UNIT_SQL = `
  SELECT v.tambon, v.village_no, v.unit_code
  FROM villages v
  INNER JOIN units u ON u.code = v.unit_code AND u.active = 1 AND ${SQL_NOT_OFFICE}
  WHERE v.active = 1`;

const VILLAGES_SQL = `
  SELECT tambon, village_no, unit_code, name_th
  FROM villages
  WHERE active = 1`;

const UNITS_SQL = `
  SELECT u.code, u.name, u.hospcode9
  FROM units u
  WHERE u.active = 1 AND ${SQL_NOT_OFFICE}`;

export interface RegistryUnit {
  /** What the `hospcode` filter calls the unit: its 9-digit code, or its own code without one. */
  key: string;
  code: string;
  hospcode9: string;
  name: string;
}

export interface RegistryVillage {
  tambon: string;
  village_no: number;
  name_th: string;
  /** `null` when no working unit looks after it. */
  unit: RegistryUnit | null;
}

export interface RegistryPlace {
  tambon: string;
  village_no: number;
  hospcode: string;
}

interface VillageRow {
  tambon: string;
  village_no: number;
  unit_code: string;
  name_th: string;
}

/**
 * The service unit of people in the registry (ADR-0021): the unit of their village, and the unit
 * code of the registry only where the village has none.
 */
export class RegistryUnits {
  private readonly byVillage = new Map<string, RegistryVillage>();
  private readonly byHospcode = new Map<string, RegistryUnit>();
  private readonly byCode = new Map<string, RegistryUnit>();

  private constructor(
    units: { code: string; name: string; hospcode9: string }[],
    villages: VillageRow[],
  ) {
    for (const { code, name, hospcode9 } of units) {
      const unit = { key: hospcode9 || code, code, hospcode9, name };
      this.byCode.set(code, unit);
      if (hospcode9) this.byHospcode.set(hospcode9, unit);
    }
    for (const { tambon, village_no, unit_code, name_th } of villages) {
      const unit = this.byCode.get(unit_code) ?? null;
      if (unit || !this.villageOf(tambon, village_no)) {
        this.byVillage.set(`${tambon}|${village_no}`, { tambon, village_no, name_th, unit });
      }
    }
  }

  static async load(db: D1Database): Promise<RegistryUnits> {
    const [units, villages] = await db.batch([db.prepare(UNITS_SQL), db.prepare(VILLAGES_SQL)]);
    return new RegistryUnits(
      (units?.results ?? []) as { code: string; name: string; hospcode9: string }[],
      (villages?.results ?? []) as VillageRow[],
    );
  }

  resolve({ tambon, village_no, hospcode }: RegistryPlace): RegistryUnit | null {
    return this.villageOf(tambon, village_no)?.unit ?? this.byHospcode.get(hospcode) ?? null;
  }

  /** Every working unit, also one without anybody in the registry. */
  get all(): RegistryUnit[] {
    return [...this.byCode.values()];
  }

  /** Every active village, also one without a unit or without anybody in the registry. */
  get villages(): RegistryVillage[] {
    return [...this.byVillage.values()];
  }

  /** The unit as the API describes it on a person. */
  describe(place: RegistryPlace) {
    const unit = this.resolve(place);
    return {
      unitKey: unit?.key ?? '',
      unitName: unit?.name ?? '',
      unitFromVillage: unit !== null && place.hospcode !== unit.key,
    };
  }

  /** The unit that a `hospcode` filter means, by its 9-digit code or its own code. */
  find(filter: string): RegistryUnit | null {
    return this.byHospcode.get(filter.toUpperCase()) ?? this.byCode.get(filter) ?? null;
  }

  /** The village of a person, if `villages` has it. */
  villageOf(tambon: string, villageNo: number): RegistryVillage | null {
    return this.byVillage.get(`${tambon}|${villageNo}`) ?? null;
  }

  /** The registry row has the unit code of another unit than its village. */
  codeDiffersFromVillage({ tambon, village_no, hospcode }: RegistryPlace): boolean {
    const villageUnit = this.villageOf(tambon, village_no)?.unit;
    if (!villageUnit || hospcode === '') return false;
    // A unit without a 9-digit code can only be told from the units that have one
    return villageUnit.hospcode9
      ? villageUnit.hospcode9 !== hospcode
      : this.byHospcode.has(hospcode);
  }

  /** The people of a unit in SQL, by the same rule as `resolve`. */
  where(filter: string): { sql: string; params: string[] } {
    const withoutVillageUnit = `${SQL_VILLAGE} NOT IN (SELECT tambon, village_no FROM (${VILLAGES_WITH_UNIT_SQL}))`;
    if (filter === UNASSIGNED_HOSPCODE_FILTER) {
      return {
        sql: `(${withoutVillageUnit} AND pr.hospcode NOT IN (SELECT hospcode9 FROM (${UNITS_SQL}) WHERE hospcode9 != ''))`,
        params: [],
      };
    }
    const unit = this.find(filter);
    // A code of the registry that no unit has: an old link to it still finds the people who carry it
    if (!unit) return { sql: 'pr.hospcode = ?', params: [filter.toUpperCase()] };

    const inVillages = `${SQL_VILLAGE} IN (SELECT tambon, village_no FROM (${VILLAGES_WITH_UNIT_SQL}) WHERE unit_code = ?)`;
    return unit.hospcode9
      ? {
          sql: `(${inVillages} OR (${withoutVillageUnit} AND pr.hospcode = ?))`,
          params: [unit.code, unit.hospcode9],
        }
      : { sql: inVillages, params: [unit.code] };
  }
}
