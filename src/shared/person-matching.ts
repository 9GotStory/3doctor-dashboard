/**
 * Who is the same person on the two elderly lists, on the list of the year before and in the
 * registry (ADR-0029, decision 1). These rules have no other copy.
 */
import { EARLIEST_BIRTH_YEAR } from './personal-registry';

/** Columns of the elderly lists that are read to match people. No response or log may hold them. */
export const SOURCE_MASKED_ID_COLUMN = 'เลขบัตรประชาชน';
export const BIRTH_DATE_COLUMN = 'วัน/เดือน/ปี(เกิด)';

export interface PersonIdentity {
  tambon: string;
  name: string;
  /** The first 8 digits of the national ID; blank when the source does not show them. */
  idDigits: string;
  /** พ.ศ.; `null` when the source has none that can be used. */
  birthYear: number | null;
  /** Month and day as `MM-DD`; blank when the source does not give both. */
  birthDay: string;
}

/** What two rows about one person have in common: the tambon, and the name without spaces. */
export const personInTambon = (tambon: string, fullName: string) =>
  `${tambon.trim()}|${fullName.replace(/\s+/g, '')}`;

/** From an ID as a source shows it: `12345678XXXXX` on the lists, `1-2345-6789X-XX-X` in the registry. */
export const readIdDigits = (shownId: unknown): string =>
  /^\d{8}/.exec(String(shownId ?? '').replace(/[\s-]/g, ''))?.[0] ?? '';

export function readBirthYear(year: unknown, latest = Infinity): number | null {
  const birthYear = Number.parseInt(String(year ?? ''), 10);
  return birthYear >= EARLIEST_BIRTH_YEAR && birthYear <= latest ? birthYear : null;
}

export function toBirthDay(day: unknown, month: unknown): string {
  const [d, m] = [Number(day), Number(month)];
  const isDay =
    Number.isInteger(d) && Number.isInteger(m) && d >= 1 && d <= 31 && m >= 1 && m <= 12;
  return isDay ? `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '';
}

/** From a birth date of the lists: `dd-mm-yyyy`, `dd/mm/yyyy`, or ISO where the cell was a date. */
export function readBirthDay(date: unknown): string {
  const text = String(date ?? '').trim();
  const iso = /^\d{4}-(\d{1,2})-(\d{1,2})/.exec(text);
  if (iso) return toBirthDay(iso[2], iso[1]);
  const dayFirst = /^(\d{1,2})[-/](\d{1,2})[-/]\d{4}$/.exec(text);
  return dayFirst ? toBirthDay(dayFirst[1], dayFirst[2]) : '';
}

/** Whether both rows give a value and the two values differ. */
const differ = (a: string, b: string) => a !== '' && b !== '' && a !== b;

/** How well two rows of one name and tambon fit: 0 for two people, 3 for an equal birth date. */
function compareIdentities(a: PersonIdentity, b: PersonIdentity): 0 | 1 | 2 | 3 {
  if (differ(a.idDigits, b.idDigits)) return 0;
  // A row without a birth year fits any
  if (a.birthYear === null || b.birthYear === null) return 1;
  const gap = Math.abs(a.birthYear - b.birthYear);
  if (gap > 0) return gap === 1 ? 1 : 0;
  return a.birthDay !== '' && a.birthDay === b.birthDay ? 3 : 2;
}

/** Rows without a name are left out: nobody knows who they are about. */
function groupNamesakes<T extends PersonIdentity>(people: readonly T[]): Map<string, T[]> {
  const byName = new Map<string, T[]>();
  for (const person of people) {
    if (person.name.trim() === '') continue;
    const key = personInTambon(person.tambon, person.name);
    const namesakes = byName.get(key);
    if (namesakes) namesakes.push(person);
    else byName.set(key, [person]);
  }
  return byName;
}

/**
 * Finds the rows about the same person: of those with the same name and tambon, the ones that fit
 * best. More than one can fit equally well, and the caller decides what that means.
 */
export function indexPeople<T extends PersonIdentity>(
  people: readonly T[],
): (person: PersonIdentity) => T[] {
  const byName = groupNamesakes(people);
  return (person) => {
    const namesakes = byName.get(personInTambon(person.tambon, person.name)) ?? [];
    const fits = namesakes.map((namesake) => compareIdentities(person, namesake));
    const best = Math.max(0, ...fits);
    return best === 0 ? [] : namesakes.filter((_, i) => fits[i] === best);
  };
}

/**
 * The rows of one list about a person whom an earlier row of it is about. One source wrote both,
 * so nothing that both rows give may differ, also not the birth year by one.
 */
export function findRepeated<T extends PersonIdentity>(list: readonly T[]): Set<T> {
  const isSame = (a: T, b: T) =>
    !differ(a.idDigits, b.idDigits) &&
    !differ(a.birthDay, b.birthDay) &&
    (a.birthYear === null || b.birthYear === null || a.birthYear === b.birthYear);
  const repeated = new Set<T>();
  for (const namesakes of groupNamesakes(list).values()) {
    namesakes.forEach((person, i) => {
      if (namesakes.slice(0, i).some((earlier) => isSame(earlier, person))) repeated.add(person);
    });
  }
  return repeated;
}
