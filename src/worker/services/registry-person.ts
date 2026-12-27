import { readBirthYear, readIdDigits, toBirthDay, type PersonIdentity } from '@shared/index';

/** What a registry row `pr` is matched by. */
export const SQL_REGISTRY_PERSON = `pr.tambon, pr.first_name || pr.last_name AS name,
  pr.cid_masked, pr.birth_day, pr.birth_month, pr.birth_year_be`;

export interface RegistryPersonRow {
  tambon: string;
  name: string;
  cid_masked: string;
  birth_day: string;
  birth_month: string;
  birth_year_be: string;
}

export const readRegistryPerson = (row: RegistryPersonRow): PersonIdentity => ({
  tambon: row.tambon,
  name: row.name,
  idDigits: readIdDigits(row.cid_masked),
  birthYear: readBirthYear(row.birth_year_be),
  birthDay: toBirthDay(row.birth_day, row.birth_month),
});
