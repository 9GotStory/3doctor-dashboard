import { describeShare, formatCount, padStart } from '@/features/overview/format';
import type { PersonalPopulationResponse } from '@/types/api';
import { DEPENDENTS, getUnitName, joinUnitNames, SMALLEST_SHARE_BASE, sum } from './vulnerable';

type Population = PersonalPopulationResponse;
type AgeBand = Population['ageBands'][number];

const OLDER = 'ผู้ที่มีอายุ 60 ปีขึ้นไป';

const countBand = (band: AgeBand) => band.male + band.female + band.unstated;

/** People in the bands that start at these ages, whatever their sex. */
export const countAges = ({ ageBands }: Population, from: number, to = Infinity) =>
  sum(ageBands.filter((band) => band.from >= from && band.from <= to).map(countBand));

const isLast = (bands: readonly AgeBand[], band: AgeBand) => band === bands.at(-1);
const nameBand = (bands: readonly AgeBand[], band: AgeBand) =>
  isLast(bands, band) ? `${band.from} ปีขึ้นไป` : `${band.from} ถึง ${band.from + 4} ปี`;

export function describeAges(data: Population): string {
  const known = data.people - data.unknownAge;
  if (known === 0) return 'ทะเบียนไม่มีปีเกิดที่ใช้ได้ จึงยังบอกโครงสร้างอายุไม่ได้';
  const aged60 = countAges(data, 60);
  const hasShare = known >= SMALLEST_SHARE_BASE;
  const most = Math.max(...data.ageBands.map(countBand));
  const largest = data.ageBands.filter((band) => countBand(band) === most);
  return [
    `${OLDER}มี ${formatCount(aged60)} คน${hasShare ? ` หรือ${padStart(describeShare((aged60 / known) * 100))} ${data.unknownAge > 0 ? 'ของผู้ที่มีข้อมูลอายุในทะเบียน' : 'ของทะเบียน'}` : ''}`,
    ...(largest.length === 1 ? [`ช่วงอายุที่มีคนมากที่สุดคือ ${nameBand(data.ageBands, largest[0]!)}`] : []),
    hasShare
      ? 'สัดส่วนนี้คิดจากผู้ที่อยู่ในทะเบียน 3 หมอ ไม่ใช่จากประชากรทั้งอำเภอ'
      : 'จำนวนนี้นับเฉพาะผู้ที่อยู่ในทะเบียน 3 หมอ ไม่ใช่ประชากรทั้งอำเภอ',
  ].join(' ');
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
  return `เด็กเล็กส่วนใหญ่น่าจะยังไม่มีชื่อในทะเบียน เพราะ${few} ขณะที่มีเด็กอายุ ${aged5To9 === older ? '5 ถึง 9' : '10 ถึง 14'} ปี ${formatCount(older)} คน จึงไม่ควรใช้ทะเบียนนี้แทนจำนวนเด็กเล็กของอำเภอ`;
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

const NOT_A_POPULATION = 'จึงไม่ควรนำจำนวนคนในทะเบียนไปเทียบกันในฐานะจำนวนประชากรของหน่วยบริการ';

export function describeUnitAges(units: readonly UnitAges[]): string {
  const measured = units.flatMap(({ name, isUnassigned, shares }) =>
    shares && !isUnassigned ? [{ name, ...shares }] : [],
  );
  const [most, least] = [measured[0], measured.at(-1)];
  if (!most || !least || measured.length < 2) {
    return 'มีหน่วยบริการไม่ถึง 2 แห่งที่มีจำนวนคนมากพอจะแสดงสัดส่วน จึงยังเทียบกันไม่ได้';
  }
  const isEven = describeShare(most.aged60) === describeShare(least.aged60);
  const parts = [
    isEven
      ? `${OLDER}มีสัดส่วน${padStart(describeShare(most.aged60))} เท่ากันในทะเบียนของหน่วยบริการ ${formatCount(measured.length)} แห่ง`
      : `${OLDER}มีสัดส่วนต่างกันไปในทะเบียนของแต่ละหน่วยบริการ ตั้งแต่${padStart(describeShare(least.aged60))} ใน ${least.name} ถึง${padStart(describeShare(most.aged60))} ใน ${most.name}`,
  ];
  const few = measured.filter((unit) => unit.under15 < FEW_CHILDREN);
  if (few.length > 0) {
    const who =
      few.length > 3
        ? `หน่วยบริการ ${formatCount(few.length)} แห่ง`
        : ` ${joinUnitNames(few.map((unit) => unit.name))} `;
    const none = few.every((unit) => unit.under15 === 0);
    parts.push(`ส่วนทะเบียนของ${who}${none ? '' : 'แทบ'}ไม่มีเด็กอายุต่ำกว่า 15 ปี`);
  }
  const isUneven =
    (few.length > 0 && measured.some((unit) => unit.under15 >= SOME_CHILDREN)) ||
    most.aged60 - least.aged60 >= LARGE_GAP;
  parts.push(
    isUneven
      ? `ความแตกต่างมากเช่นนี้น่าจะเกิดจากการขึ้นทะเบียนที่ไม่เท่ากัน มากกว่าโครงสร้างประชากรที่ต่างกันจริง ${NOT_A_POPULATION}`
      : `ทะเบียนมีเฉพาะผู้ที่อยู่ในระบบ 3 หมอ ${NOT_A_POPULATION}`,
  );
  return parts.join(' ');
}

type DependencyBand = Population['dependencyByBand'][number];

const countGrouped = (band: DependencyBand) => band.social + band.homebound + band.bedridden;

/** People aged 60 and over, with and without a dependency group. */
export function countGroups({ dependencyByBand }: Population) {
  const withGroup = sum(dependencyByBand.map(countGrouped));
  const withoutGroup = sum(dependencyByBand.map((band) => band.none));
  return { aged60: withGroup + withoutGroup, withGroup, withoutGroup };
}

export function describeGroupGap(data: Population): string {
  const { aged60, withoutGroup } = countGroups(data);
  if (data.people === data.unknownAge) {
    return 'ทะเบียนไม่มีปีเกิดที่ใช้ได้ จึงยังบอกไม่ได้ว่าผู้ใดเป็นผู้สูงอายุ';
  }
  if (aged60 === 0) return 'ไม่พบผู้สูงอายุในทะเบียน';
  if (withoutGroup === 0) {
    return `ผู้สูงอายุในทะเบียน ${formatCount(aged60)} คนจัดกลุ่มแล้ว${aged60 > 1 ? 'ทุกคน' : ''}`;
  }
  const first = data.dependencyByBand.find((band) => band.from === 60);
  const youngest = first?.none ?? 0;
  const youngestPeople = first ? countGrouped(first) + first.none : 0;
  const older = data.dependencyByBand.filter((band) => band.from > 60);
  const olderGrouped = sum(older.map(countGrouped));
  const olderPeople = olderGrouped + sum(older.map((band) => band.none));
  const olderPercent = (olderGrouped / olderPeople) * 100;
  const parts = [`ผู้สูงอายุในทะเบียน ${formatCount(withoutGroup)} คนยังไม่ได้จัดกลุ่ม`];
  const who = withoutGroup > 1 ? 'ซึ่งทุกคนมีอายุ' : 'ซึ่งมีอายุ';
  if (youngest === withoutGroup) parts.push(`${who} 60 ถึง 64 ปี`);
  else if (youngest === 0) parts.push(`${who} 65 ปีขึ้นไป`);
  else parts.push(`ในจำนวนนี้ ${formatCount(youngest)} คนมีอายุ 60 ถึง 64 ปี`);
  // The largest group in number and in share: each alone can mislead
  if (
    youngest * 2 > withoutGroup &&
    olderPeople >= SMALLEST_SHARE_BASE &&
    olderPercent > (1 - youngest / youngestPeople) * 100
  ) {
    parts.push(
      `ขณะที่ผู้ที่มีอายุ 65 ปีขึ้นไปจัดกลุ่มแล้ว${padStart(describeShare(olderPercent))}`,
      'ผู้ที่เพิ่งเข้าสู่วัยสูงอายุจึงเป็นกลุ่มที่ยังไม่ได้จัดกลุ่มมากที่สุด',
    );
  }
  return parts.join(' ');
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
