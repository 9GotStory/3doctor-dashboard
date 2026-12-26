import { PERSONAL_DISEASE_FIELDS, type PersonalCompletenessResponse } from '@shared/index';
import {
  isAged,
  loadRegistry,
  UnitTable,
  type Household,
  type RegistryPerson,
} from './personal-people';
import { SQL_VILLAGE_NO } from './personal-units';

type Fields = PersonalCompletenessResponse['district'];

const emptyFields = (): Fields => ({
  unitCode: { recorded: 0, base: 0 },
  doctor1: { recorded: 0, base: 0 },
  doctor2: { recorded: 0, base: 0 },
  doctor3: { recorded: 0, base: 0 },
  group60To64: { recorded: 0, base: 0 },
  group65Up: { recorded: 0, base: 0 },
  homesWithOsk: { recorded: 0, base: 0 },
  phone: { recorded: 0, base: 0 },
  disease: { recorded: 0, base: 0 },
});

function addTo(field: { recorded: number; base: number }, recorded: boolean) {
  field.base += 1;
  if (recorded) field.recorded += 1;
}

function addPerson(fields: Fields, person: RegistryPerson) {
  const [no1, no2, no3] = person.missingDoctors;
  addTo(fields.unitCode, person.hospcode !== '');
  addTo(fields.doctor1, !no1);
  addTo(fields.doctor2, !no2);
  addTo(fields.doctor3, !no3);
  addTo(fields.phone, person.phone);
  addTo(fields.disease, person.disease);
  if (isAged(person, 60, 64)) addTo(fields.group60To64, person.group !== null);
  if (isAged(person, 65)) addTo(fields.group65Up, person.group !== null);
}

const addHome = (fields: Fields, { members }: Household) =>
  addTo(
    fields.homesWithOsk,
    members.some((m) => m.osk),
  );

const diseaseLabel = (name: string) =>
  JSON.stringify(PERSONAL_DISEASE_FIELDS.find((d) => d.name === name)!.label);

/** What the people that `loadRegistry` reads do not carry. */
async function queryRecorded(db: D1Database) {
  const row = await db
    .prepare(
      `SELECT SUM(instr(diseases_json, ?) > 0) AS diabetes,
              SUM(instr(diseases_json, ?) > 0) AS hypertension,
              SUM(trim(telephone) != '') AS phones
       FROM personal_records
       WHERE is_active = 1 AND detail_synced_at IS NOT NULL`,
    )
    .bind(diseaseLabel('dise7'), diseaseLabel('dise8'))
    .first<Record<'diabetes' | 'hypertension' | 'phones', number | null>>();
  return {
    diabetes: row?.diabetes ?? 0,
    hypertension: row?.hypertension ?? 0,
    phonesOnRecord: row?.phones ?? 0,
  };
}

/** National IDs that several people carry, found by the blind index: nothing is decrypted. */
async function queryRepeatedIds(db: D1Database) {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS ids, SUM(villages > 1) AS in_several_villages
       FROM (
         -- A person without a หมู่ is in another village only when the tambon differs
         SELECT max(
           COUNT(DISTINCT CASE WHEN ${SQL_VILLAGE_NO} > 0 THEN pr.tambon || '|' || ${SQL_VILLAGE_NO} END),
           COUNT(DISTINCT CASE WHEN pr.tambon != '' THEN pr.tambon END)
         ) AS villages
         FROM personal_records pr
         WHERE pr.is_active = 1 AND pr.detail_synced_at IS NOT NULL AND pr.cid_hmac != ''
         GROUP BY pr.cid_hmac
         HAVING COUNT(*) > 1
       )`,
    )
    .first<{ ids: number; in_several_villages: number | null }>();
  return {
    repeatedIds: row?.ids ?? 0,
    repeatedIdsInSeveralVillages: row?.in_several_villages ?? 0,
  };
}

/** Figures of the ความครบถ้วน tab: `GET /api/personal/completeness` (ADR-0021). */
export async function queryPersonalCompleteness(
  db: D1Database,
  nowMs: number,
): Promise<PersonalCompletenessResponse> {
  const { ageYear, units, people, households } = await loadRegistry(db, nowMs);
  const recorded = await queryRecorded(db);
  const repeatedIds = await queryRepeatedIds(db);

  const district = emptyFields();
  const unitTable = new UnitTable(units, () => ({
    people: 0,
    fields: emptyFields(),
    aged60: 0,
    aged60Dependents: 0,
  }));
  for (const person of people) {
    const unit = unitTable.of(person.unit);
    unit.people += 1;
    addPerson(district, person);
    addPerson(unit.fields, person);
    if (isAged(person, 60)) {
      unit.aged60 += 1;
      if (person.dependent) unit.aged60Dependents += 1;
    }
  }
  for (const home of households) {
    addHome(district, home);
    addHome(unitTable.of(home.unit).fields, home);
  }

  const countAged = (from: number, to: number) => people.filter((p) => isAged(p, from, to)).length;
  const dependents = people.filter((p) => p.dependent);
  const withoutUnitCode = people.filter((p) => p.hospcode === '');
  return {
    ageYear,
    people: people.length,
    district,
    units: unitTable.list((u) => u.people),
    cautions: {
      under5: countAged(0, 4),
      aged5To9: countAged(5, 9),
      aged10To14: countAged(10, 14),
      ...recorded,
      dependents: dependents.length,
      dependentsWithoutDisease: dependents.filter((p) => !p.disease).length,
      ...repeatedIds,
      codeDiffersFromVillage: people.filter((p) =>
        units.codeDiffersFromVillage({
          tambon: p.tambon,
          village_no: p.villageNo,
          hospcode: p.hospcode,
        }),
      ).length,
      withoutUnitCode: withoutUnitCode.length,
      withoutUnitCodeResolved: withoutUnitCode.filter((p) => p.unit !== null).length,
    },
  };
}
