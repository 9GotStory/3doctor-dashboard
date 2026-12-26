import { formatCount } from '@/features/overview/format';
import type { PersonalPopulationResponse } from '@/types/api';
import { DEPENDENTS, getShare, getUnitName, SMALLEST_SHARE_BASE, sum } from './vulnerable';

type Population = PersonalPopulationResponse;
type AgeBand = Population['ageBands'][number];

const countBand = (band: AgeBand) => band.male + band.female + band.unstated;

/** People in the bands that start at these ages, whatever their sex. */
export const countAges = ({ ageBands }: Population, from: number, to = Infinity) =>
  sum(ageBands.filter((band) => band.from >= from && band.from <= to).map(countBand));

const isLast = (bands: readonly AgeBand[], band: AgeBand) => band === bands.at(-1);
const nameBand = (bands: readonly AgeBand[], band: AgeBand) =>
  isLast(bands, band) ? `${band.from} ปีขึ้นไป` : `${band.from} ถึง ${band.from + 4} ปี`;

/** People of known age, those aged 60 and over and their share. */
export function countOlder(data: Population) {
  const known = data.people - data.unknownAge;
  const aged60 = countAges(data, 60);
  return { known, aged60, percent: getShare(aged60, known) };
}

export const countChildren = (data: Population) => ({
  under5: countAges(data, 0, 0),
  aged5To9: countAges(data, 5, 5),
  aged10To14: countAges(data, 10, 10),
});

/** Children under 5 count as missing when an older band of children has more than twice as many. */
export function describeChildren({
  under5,
  aged5To9,
  aged10To14,
}: ReturnType<typeof countChildren>): string {
  const older = Math.max(aged5To9, aged10To14);
  if (under5 * 2 >= older) return 'ทะเบียนอาจมีเด็กไม่ครบทุกคน จึงไม่ควรใช้แทนจำนวนเด็กของอำเภอ';
  const few =
    under5 === 0 ? 'ไม่มีเด็กอายุต่ำกว่า 5 ปีเลย' : `มีเด็กอายุต่ำกว่า 5 ปีเพียง ${formatCount(under5)} คน`;
  return `เด็กเล็กส่วนใหญ่น่าจะยังไม่มีชื่อในทะเบียน เพราะ${few} แต่มีเด็กอายุ ${aged5To9 === older ? '5 ถึง 9' : '10 ถึง 14'} ปี ${formatCount(older)} คน จึงไม่ควรใช้แทนจำนวนเด็กเล็กของอำเภอ`;
}

/** One row of the pyramid. */
export interface AgeRow extends AgeBand {
  name: string;
  longName: string;
  /** Men as a negative number, which draws them to the left of the middle. */
  left: number;
  isAged60: boolean;
}

/** From the oldest down, as a pyramid stands. */
export const getAgeRows = ({ ageBands }: Population): AgeRow[] =>
  ageBands
    .map((band) => ({
      ...band,
      name: isLast(ageBands, band) ? `${band.from} ขึ้นไป` : `${band.from}–${band.from + 4}`,
      longName: nameBand(ageBands, band),
      left: -band.male,
      isAged60: band.from >= 60,
    }))
    .toReversed();

/** The end of an axis of head counts: a round number whose half, the tick between, is whole. */
export function getAxisEnd(most: number): number {
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, most))));
  const steps = unit === 1 ? [2, 4, 6, 8, 10] : [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10];
  return Math.round(steps.find((step) => step * unit >= most)! * unit);
}

export interface UnitAges {
  code: string;
  name: string;
  isUnassigned: boolean;
  /** People of known age, the whole of the bar. */
  known: number;
  /** In percent, adding up to 100. `null` for a small group. */
  shares: { aged60: number; aged15To59: number; under15: number } | null;
}

/** From the largest share aged 60 and over down, then units too small for a share. */
export const getUnitAges = ({ units }: Population): UnitAges[] =>
  units
    // Nobody without a service unit is not a finding
    .filter((unit) => !unit.isUnassigned || unit.people > 0)
    .map((unit): UnitAges => {
      const { aged60, aged15To59, under15 } = unit;
      const known = aged60 + aged15To59 + under15;
      const percentOf = (count: number) => (count / known) * 100;
      return {
        code: unit.key,
        name: getUnitName(unit),
        isUnassigned: unit.isUnassigned ?? false,
        known,
        shares:
          known < SMALLEST_SHARE_BASE
            ? null
            : {
                aged60: percentOf(aged60),
                aged15To59: percentOf(aged15To59),
                under15: percentOf(under15),
              },
      };
    })
    .toSorted(
      (a, b) =>
        Number(a.isUnassigned) - Number(b.isUnassigned) ||
        (b.shares?.aged60 ?? -1) - (a.shares?.aged60 ?? -1) ||
        a.name.localeCompare(b.name, 'th'),
    );

/** A registry has hardly any children when fewer than this percentage of its people are under 15. */
const FEW_CHILDREN = 1;
/** In a registry with children, at least this percentage of its people are under 15. */
const SOME_CHILDREN = 5;
/** Percentage points between two shares aged 60 and over that uneven registration may explain. */
const LARGE_GAP = 20;

/** Whether the age mix of units differs so much that they must have registered people unevenly. */
export function isUnevenlyRegistered(units: readonly UnitAges[]): boolean {
  const shares = units.flatMap((unit) => (unit.shares && !unit.isUnassigned ? [unit.shares] : []));
  if (shares.length < 2) return false;
  const under15 = shares.map((share) => share.under15);
  const aged60 = shares.map((share) => share.aged60);
  return (
    (Math.min(...under15) < FEW_CHILDREN && Math.max(...under15) >= SOME_CHILDREN) ||
    Math.max(...aged60) - Math.min(...aged60) >= LARGE_GAP
  );
}

type DependencyBand = Population['dependencyByBand'][number];

const countGrouped = (band: DependencyBand) => band.social + band.homebound + band.bedridden;

/** People aged 60 and over, with and without a dependency group. */
export function countGroups({ dependencyByBand }: Population) {
  const withGroup = sum(dependencyByBand.map(countGrouped));
  const withoutGroup = sum(dependencyByBand.map((band) => band.none));
  return { aged60: withGroup + withoutGroup, withGroup, withoutGroup };
}

/** Blank unless most of those without a group are the newly old, aged 60 to 64. */
export function describeNewlyOld(data: Population): string {
  const { withoutGroup } = countGroups(data);
  const newlyOld = data.dependencyByBand.find((band) => band.from === 60)?.none ?? 0;
  if (newlyOld * 2 <= withoutGroup) return '';
  return `ผู้สูงอายุที่ยังไม่ได้จัดกลุ่มส่วนใหญ่เพิ่งเข้าสู่วัยสูงอายุ โดย ${formatCount(newlyOld)} จาก ${formatCount(withoutGroup)} คนมีอายุ 60 ถึง 64 ปี`;
}

const GROUP_BANDS = [
  { name: 'อายุ 60 ถึง 69 ปี', from: 60, to: 69 },
  { name: 'อายุ 70 ถึง 79 ปี', from: 70, to: 79 },
  { name: 'อายุ 80 ปีขึ้นไป', from: 80, to: Infinity },
];

/** The groups of those who have one, in three age bands. */
export const getGroupBands = ({ dependencyByBand }: Population) =>
  GROUP_BANDS.map(({ name, from, to }) => {
    const bands = dependencyByBand.filter((band) => band.from >= from && band.from <= to);
    return {
      name,
      social: sum(bands.map((band) => band.social)),
      homebound: sum(bands.map((band) => band.homebound)),
      bedridden: sum(bands.map((band) => band.bedridden)),
      people: sum(bands.map(countGrouped)),
    };
  });

/** Blank when nobody under 60 carries a group. */
export function describeUnder60({ people, dependents }: Population['under60WithGroup']): string {
  if (people === 0) return '';
  return `ผู้ที่มีอายุต่ำกว่า 60 ปีในทะเบียน ${formatCount(people)} คนมีบันทึกว่าอยู่ในกลุ่มของผู้สูงอายุ ${
    dependents > 0
      ? `ในจำนวนนี้ ${formatCount(dependents)} คนเป็น${DEPENDENTS} ซึ่งอาจเป็นผู้พิการหรือผู้ป่วยที่ต้องการการดูแลเช่นเดียวกัน`
      : `โดยไม่มี${DEPENDENTS}`
  }`;
}
