import { readCitizensScreened, readNcdsItems, type VolunteerCare } from '@shared/index';
import { formatCount, joinThaiList } from '@/features/overview/format';
import { summarizeProgress, type StageGroup } from './progress';
import type { NcdsRecord } from './types';

/** What the 3-doctor registry counts for each อสม. (ADR-0017); `null` for one not found there. */
export type CareByRecord = ReadonlyMap<NcdsRecord, VolunteerCare | null>;

/** Known before the charts load, so their placeholders take the same room. */
export const LOAD_CHART_HEIGHT = 280;
export const COVERAGE_ROW_HEIGHT = 38;

const aged35Plus = (care: VolunteerCare) => care.aged35To59 + care.aged60Plus;
const percentOf = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);
const formatShare = (percent: number) => `ร้อยละ ${percent.toFixed(1)}`;

/** Work done, compared with the people whom the อสม. look after. */
export interface CareComparison {
  title: string;
  figures: string;
  /** Length of the meter, possibly above 100. `null` when there is nothing to compare with. */
  percent: number | null;
  note?: string;
}

/** Places of the related items in `NCDS_STATUS_COLUMNS`. */
const ITEM = { advice: 2, osk: 3, homeVisit: 4 } as const;

/** อสม. with one kind of person in their care, and how many of them did the related item. */
function countRelated(
  matched: ReadonlyArray<readonly [NcdsRecord, VolunteerCare]>,
  kind: 'chronicDisease' | 'homebound' | 'oskMembers',
  item: keyof typeof ITEM,
) {
  const having = matched.filter(([, care]) => care[kind] > 0);
  return {
    volunteers: having.length,
    people: having.reduce((sum, [, care]) => sum + care[kind], 0),
    done: having.filter(([record]) => readNcdsItems(record)[ITEM[item]]).length,
  };
}

/** `null` when none of these อสม. was found in the registry. */
export function compareWithCare(
  records: readonly NcdsRecord[],
  careOf: CareByRecord,
  isRunning: boolean,
): CareComparison[] | null {
  const matched = records.flatMap((record) => {
    const care = careOf.get(record);
    return care ? [[record, care] as const] : [];
  });
  if (matched.length === 0) return null;
  const already = isRunning ? 'แล้ว' : '';

  let citizens = 0;
  let aged35To59 = 0;
  let aged60Plus = 0;
  let unstated = 0;
  for (const [record, care] of matched) {
    const screened = readCitizensScreened(record);
    // Nobody to compare with; the note below speaks of missing head counts only
    if (aged35Plus(care) === 0) continue;
    if (screened === null) {
      unstated += 1;
      continue;
    }
    citizens += screened;
    aged35To59 += care.aged35To59;
    aged60Plus += care.aged60Plus;
  }
  const people = aged35To59 + aged60Plus;
  const leftOut =
    unstated > 0 ? `ไม่รวม อสม. ${formatCount(unstated)} คนที่ข้อมูลไม่ได้ระบุจำนวนประชาชน` : '';

  const relatedTo = (
    title: string,
    { volunteers, done, people: inCare }: ReturnType<typeof countRelated>,
    describeNote: (people: string) => string | undefined,
  ): CareComparison =>
    volunteers === 0
      ? { title, figures: 'ไม่พบผู้ที่อยู่ในกลุ่มนี้ตามที่บันทึกไว้', percent: null }
      : {
          title,
          figures: `อสม. ${formatCount(done)} คน จาก ${formatCount(volunteers)} คน คิดเป็น${formatShare(percentOf(done, volunteers))}`,
          percent: percentOf(done, volunteers),
          note: describeNote(formatCount(inCare)),
        };

  const osk = countRelated(matched, 'oskMembers', 'osk');
  return [
    {
      title: `ประชาชนที่คัดกรอง${already} เทียบกับผู้ที่มีอายุ 35 ปีขึ้นไปในความดูแล`,
      ...(people > 0
        ? {
            figures: `${formatCount(citizens)} คน เทียบกับ ${formatCount(people)} คน คิดเป็น${formatShare(percentOf(citizens, people))}`,
            percent: percentOf(citizens, people),
            note: `ในความดูแลมีผู้ที่มีอายุ 35 ถึง 59 ปี ${formatCount(aged35To59)} คน และ 60 ปีขึ้นไป ${formatCount(aged60Plus)} คน ${leftOut}`.trimEnd(),
          }
        : {
            figures: leftOut
              ? 'ข้อมูลไม่ได้ระบุจำนวนประชาชนที่คัดกรอง จึงเทียบไม่ได้'
              : 'ไม่มีผู้ที่มีอายุ 35 ปีขึ้นไปในความดูแล',
            percent: null,
          }),
    },
    relatedTo(
      `อสม. ที่ดูแลผู้มีโรคเรื้อรัง และให้คำแนะนำ${already}`,
      countRelated(matched, 'chronicDisease', 'advice'),
      (n) => `ผู้มีโรคเรื้อรังในความดูแลตามที่บันทึกไว้มี ${n} คน`,
    ),
    relatedTo(
      `อสม. ที่ดูแลผู้สูงอายุติดบ้านหรือติดเตียง และเยี่ยมบ้าน${already}`,
      countRelated(matched, 'homebound', 'homeVisit'),
      (n) => `ผู้สูงอายุติดบ้านหรือติดเตียงในความดูแลมี ${n} คน`,
    ),
    relatedTo(`อสม. ที่มีสมาชิก อสค. ในความดูแล และบันทึกว่าสร้าง อสค. แล้ว`, osk, (n) =>
      osk.done < osk.volunteers
        ? `สมาชิก อสค. ในความดูแลมี ${n} คน งานนี้อาจทำแล้วแต่${isRunning ? 'ยัง' : ''}ไม่ได้บันทึกในระบบ 3 หมอ`
        : `สมาชิก อสค. ในความดูแลมี ${n} คน`,
    ),
  ];
}

/** อสม. who look after a similar number of people aged 35 and over. */
export interface LoadBand {
  /** For the axis. */
  label: string;
  /** For sentences: `ดูแล…`. */
  range: string;
  volunteers: number;
  started: number;
  /** `null` = nobody in this band. */
  percent: number | null;
}

const LOAD_BANDS = [
  { upTo: 10, label: '0–10', range: 'ไม่เกิน 10 คน' },
  { upTo: 15, label: '11–15', range: ' 11 ถึง 15 คน' },
  { upTo: 20, label: '16–20', range: ' 16 ถึง 20 คน' },
  { upTo: 25, label: '21–25', range: ' 21 ถึง 25 คน' },
  { upTo: Infinity, label: '26+', range: 'ตั้งแต่ 26 คนขึ้นไป' },
] as const;

export function buildLoadBands(records: readonly NcdsRecord[], careOf: CareByRecord): LoadBand[] {
  const bands = LOAD_BANDS.map(({ label, range }) => ({ label, range, volunteers: 0, started: 0 }));
  for (const record of records) {
    const care = careOf.get(record);
    if (!care) continue;
    const band = bands[LOAD_BANDS.findIndex(({ upTo }) => aged35Plus(care) <= upTo)];
    if (!band) continue;
    band.volunteers += 1;
    if (readNcdsItems(record).includes(true)) band.started += 1;
  }
  return bands.map((band) => ({
    ...band,
    percent: band.volunteers > 0 ? percentOf(band.started, band.volunteers) : null,
  }));
}

/** One อสม. moves the share of a smaller band by more than ten points. */
const MIN_BAND = 10;
/** Shares closer than this read as alike. */
const ALIKE = 10;

/** States the shares only: that one band is behind says nothing about why. */
export function describeLoad(bands: readonly LoadBand[], isRunning: boolean): string {
  const already = isRunning ? 'แล้ว' : '';
  const large = bands.filter((b) => b.volunteers >= MIN_BAND);
  if (large.length < 2) return `มีกลุ่มที่มี อสม. ตั้งแต่ ${MIN_BAND} คนขึ้นไปไม่ถึง 2 กลุ่ม จึงเทียบกันไม่ได้`;
  const percents = large.map((b) => b.percent ?? 0);
  const [low, high] = [Math.min(...percents), Math.max(...percents)];
  const rest = bands.some((b) => b.volunteers > 0 && b.volunteers < MIN_BAND)
    ? ` ทั้งนี้ไม่รวมกลุ่มที่มี อสม. ไม่ถึง ${MIN_BAND} คน`
    : '';
  if (high === 0) return `${isRunning ? 'ยัง' : ''}ไม่มี อสม. กลุ่มใดเริ่มงาน${rest}`;
  if (low.toFixed(1) === high.toFixed(1)) {
    return `อสม. ทุกกลุ่มเริ่มงาน${already}เท่ากัน คือ ${formatShare(low)}${rest}`;
  }
  if (high - low < ALIKE) {
    return `อสม. ที่ดูแลคนมากและคนน้อยเริ่มงาน${already}ใกล้เคียงกัน คือ ${formatShare(low)} ถึง ${high.toFixed(1)}${rest}`;
  }
  const at = (percent: number) =>
    joinThaiList(large.filter((b) => b.percent === percent).map((b) => `กลุ่มที่ดูแล${b.range}`));
  return `${at(low)} เริ่มงาน${already}น้อยที่สุด คือ ${formatShare(low)} ส่วน${at(high)} เริ่มงาน${already}มากที่สุด คือ ${formatShare(high)}${rest}`;
}

const SEXES = [
  { code: 'female', name: 'อสม. หญิง', prefixes: ['นาง', 'นางสาว', 'น.ส.'] },
  { code: 'male', name: 'อสม. ชาย', prefixes: ['นาย'] },
] as const;

/** By name prefix, the only trace of sex in the NCDs data. A rank such as ส.ต. tells nothing. */
export function groupBySex(records: readonly NcdsRecord[]): {
  groups: StageGroup[];
  unknown: number;
} {
  const groups = SEXES.map(({ code, name, prefixes }) => ({
    code,
    name,
    ...summarizeProgress(
      records.filter((r) => prefixes.some((p) => p === String(r['คำนำหน้า'] ?? '').trim())),
    ),
  })).filter((group) => group.total > 0);
  return { groups, unknown: records.length - groups.reduce((sum, g) => sum + g.total, 0) };
}

export function describeSexes(groups: readonly StageGroup[], isRunning: boolean): string {
  if (groups.length === 0) return 'ระบุเพศของ อสม. จากคำนำหน้าชื่อไม่ได้';
  if (groups.every((g) => g.stages.notStarted === 0)) {
    return groups.length > 1 ? 'อสม. ทั้งหญิงและชายทุกคนเริ่มงานแล้ว' : `${groups[0]?.name}ทุกคนเริ่มงานแล้ว`;
  }
  // A share says little about a handful of people, so a small group is given in heads
  const inHeads = groups.some((g) => g.total < MIN_BAND);
  return groups
    .map(({ name, stages: { notStarted }, total }, i) => {
      const figures = inHeads
        ? ` ${formatCount(notStarted)} คน จาก ${formatCount(total)} คน`
        : formatShare(percentOf(notStarted, total));
      return i === 0
        ? `${name}${isRunning ? 'ยัง' : ''}ไม่ได้เริ่มงาน${figures}`
        : `ส่วน ${name}${figures}`;
    })
    .join(' ');
}

/** อสม. by how many citizens they screened for every hundred people aged 35+ in their care. */
export interface CoverageBand {
  name: string;
  volunteers: number;
}

/** `null` when no อสม. in view has both figures. */
export function buildCoverageBands(
  records: readonly NcdsRecord[],
  careOf: CareByRecord,
  isRunning: boolean,
): { bands: CoverageBand[]; leftOut: number } | null {
  const bands = [
    `${isRunning ? 'ยัง' : ''}ไม่ได้คัดกรอง`,
    'น้อยกว่าร้อยละ 25',
    'ร้อยละ 25 ถึง 49',
    'ร้อยละ 50 ถึง 74',
    'ร้อยละ 75 ถึง 99',
    'ร้อยละ 100 ขึ้นไป',
  ].map((name) => ({ name, volunteers: 0 }));
  let leftOut = 0;
  for (const record of records) {
    const care = careOf.get(record);
    const citizens = readCitizensScreened(record);
    if (!care || aged35Plus(care) === 0 || citizens === null) {
      leftOut += 1;
      continue;
    }
    const quarter = Math.min(Math.floor((citizens / aged35Plus(care)) * 4), 4);
    const band = bands[citizens === 0 ? 0 : quarter + 1];
    if (band) band.volunteers += 1;
  }
  return leftOut === records.length ? null : { bands, leftOut };
}

export function describeCoverage(bands: readonly CoverageBand[], isRunning: boolean): string {
  const screened = bands.slice(1).reduce((sum, b) => sum + b.volunteers, 0);
  if (screened === 0) {
    return `ในกลุ่ม อสม. ที่มีข้อมูลให้เทียบ ${isRunning ? 'ยัง' : ''}ไม่มีผู้ใดคัดกรองประชาชน`;
  }
  const half = bands.slice(3).reduce((sum, b) => sum + b.volunteers, 0);
  const lead = `ในกลุ่ม อสม. ที่คัดกรองประชาชน${isRunning ? 'แล้ว' : ''}และมีข้อมูลให้เทียบ ${formatCount(screened)} คน`;
  const reach = 'คัดกรองได้ตั้งแต่ครึ่งหนึ่งของจำนวนผู้ที่อยู่ในความดูแล';
  if (half === 0) return `${lead} ${isRunning ? 'ยัง' : ''}ไม่มีผู้ใด${reach}`;
  return half === screened ? `${lead} ทุกคน${reach}` : `${lead} มี ${formatCount(half)} คนที่${reach}`;
}

export const UNKNOWN_VILLAGE = 'unknown';

/** อสม. of one unit by the village where most of the people they look after live. */
export function groupByVillage(records: readonly NcdsRecord[], careOf: CareByRecord): StageGroup[] {
  const byVillage = new Map<
    string,
    { village: VolunteerCare['village'] | null; rows: NcdsRecord[] }
  >();
  for (const record of records) {
    const village = careOf.get(record)?.village ?? null;
    const code = village ? `${village.tambon}|${village.villageNo}` : UNKNOWN_VILLAGE;
    const entry = byVillage.get(code);
    if (entry) entry.rows.push(record);
    else byVillage.set(code, { village, rows: [record] });
  }
  const inManyTambons =
    new Set([...byVillage.values()].flatMap(({ village }) => village?.tambon ?? [])).size > 1;

  return [...byVillage]
    .map(([code, { village, rows }]) => ({
      code,
      villageNo: village?.villageNo ?? Infinity,
      name: village
        ? `หมู่ที่ ${village.villageNo} ${village.villageName}${inManyTambons ? ` ต.${village.tambon}` : ''}`
        : 'ยังระบุหมู่บ้านไม่ได้',
      ...summarizeProgress(rows),
    }))
    .toSorted(
      (a, b) =>
        Number(a.code === UNKNOWN_VILLAGE) - Number(b.code === UNKNOWN_VILLAGE) ||
        b.stages.notStarted - a.stages.notStarted ||
        a.villageNo - b.villageNo ||
        a.code.localeCompare(b.code, 'th'),
    );
}

/** Which village has the most อสม. who have not started. */
export function describeVillages(groups: readonly StageGroup[], isRunning: boolean): string {
  const known = groups.filter((g) => g.code !== UNKNOWN_VILLAGE);
  const most = Math.max(0, ...known.map((g) => g.stages.notStarted));
  if (most === 0) {
    return known.length < groups.length
      ? 'อสม. ทุกคนที่ทราบหมู่บ้านเริ่มงานแล้ว'
      : 'อสม. ในทุกหมู่บ้านเริ่มงานแล้วทุกคน';
  }
  const top = known.filter((g) => g.stages.notStarted === most);
  const idle = `อสม. ที่${isRunning ? 'ยัง' : ''}ไม่ได้เริ่มงาน`;
  const [first] = top;
  if (top.length === 1 && first) {
    const figures = `${formatCount(most)} คน จาก ${formatCount(first.total)} คน`;
    return known.length === 1
      ? `${first.name} มี ${idle} ${figures}`
      : `หมู่บ้านที่มี ${idle}มากที่สุด คือ ${first.name} จำนวน ${figures}`;
  }
  const names = top.length > 3 ? `หมู่บ้าน ${top.length} แห่ง` : joinThaiList(top.map((g) => g.name));
  return `หมู่บ้านที่มี ${idle}มากที่สุด คือ ${names} แห่งละ ${formatCount(most)} คน`;
}
