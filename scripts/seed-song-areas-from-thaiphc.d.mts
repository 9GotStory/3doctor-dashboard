export interface SubdistrictLookupRow {
  code: string;
  name_th: string;
  name_en?: string;
  postal_code?: string;
}

export interface HealthServiceLookupRow {
  code: string;
  legacy_5digit_code?: string;
  name_th: string;
  subdistrict_code?: string;
  subdistrict_name_th: string;
  health_service_type_name_th?: string;
  service_areas_json?: string;
}

export interface VillageLookupRow {
  code: string;
  village_code_8digit?: string;
  subdistrict_code: string;
  subdistrict_name_th: string;
  village_no: string | number;
  name_th: string;
}

export interface VillageUnitPairRow {
  subdistrict_id: string;
  village_no: string | number;
  health_service_id: string;
  osm_cnt?: number;
}

/** A stored row of the target, as SQLite returns it. */
export type StoredRow = Record<string, unknown>;

export interface AreaImportInput {
  subdistricts: SubdistrictLookupRow[];
  healthServices: HealthServiceLookupRow[];
  villages: VillageLookupRow[];
  villageUnitPairs: VillageUnitPairRow[];
  existingSubdistricts: StoredRow[];
  existingUnits: StoredRow[];
  existingVillages: StoredRow[];
}

export function planAreaImport(input: AreaImportInput): { sql: string; changes: string[] };

export function assertReviewed(path: string, sql: string): void;
