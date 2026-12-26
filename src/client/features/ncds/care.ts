import { readCitizensScreened, readNcdsItems, type VolunteerCare } from '@shared/index';
import { formatCount, formatShare } from '@/features/overview/format';
import { SHARE_BANDS, type CoverageBand } from '@/features/report/coverage';
import {
  areInManyTambons,
  formatVillageName,
  getVillageCode,
  sortVillageGroups,
  UNKNOWN_VILLAGE,
  UNKNOWN_VILLAGE_NAME,
} from '@/features/report/villages';
import { summarizeProgress, type StageGroup } from './progress';
import type { NcdsRecord } from './types';

/** What the 3-doctor registry counts for each อสม. (ADR-0017); `null` for one not found there. */
export type CareByRecord = ReadonlyMap<NcdsRecord, VolunteerCare | null>;

/** Known before the charts load, so their placeholders take the same room. */
export const LOAD_CHART_HEIGHT = 280;

export const aged35Plus = (care: VolunteerCare) => care.aged35To59 + care.aged60Plus;
const percentOf = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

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
    // Nobody to compare with, which is not a missing head count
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

  const relatedTo = (
    title: string,
    { volunteers, done, people: inCare }: ReturnType<typeof countRelated>,
    whom: string,
  ): CareComparison => {
    if (volunteers === 0) {
      return { title, figures: 'ฐานข้อมูล อสม. ไม่มีผู้ที่อยู่ในกลุ่มนี้', percent: null };
    }
    const percent = percentOf(done, volunteers);
    return {
      title,
      figures: `${formatCount(done)} จาก ${formatCount(volunteers)} คน (${formatShare(percent)})`,
      percent,
      note: `${whom}ในความดูแล ${formatCount(inCare)} คน`,
    };
  };

  const screenedShare = percentOf(citizens, people);
  return [
    {
      title: `ประชาชนที่คัดกรอง${already}`,
      ...(people > 0
        ? {
            figures: `${formatCount(citizens)} คน เทียบกับผู้ที่มีอายุ 35 ปีขึ้นไป ${formatCount(people)} คน (${formatShare(screenedShare)})`,
            percent: screenedShare,
            note: `อายุ 35 ถึง 59 ปี ${formatCount(aged35To59)} คน และ 60 ปีขึ้นไป ${formatCount(aged60Plus)} คน`,
          }
        : {
            figures: unstated > 0 ? 'ข้อมูลไม่ได้ระบุจำนวนประชาชน' : 'ไม่มีผู้ที่มีอายุ 35 ปีขึ้นไปในความดูแล',
            percent: null,
          }),
    },
    relatedTo(
      `อสม. ที่ดูแลผู้มีโรคเรื้อรังและให้คำแนะนำ${already}`,
      countRelated(matched, 'chronicDisease', 'advice'),
      'ผู้มีโรคเรื้อรัง',
    ),
    relatedTo(
      `อสม. ที่ดูแลผู้สูงอายุติดบ้านหรือติดเตียงและเยี่ยมบ้าน${already}`,
      countRelated(matched, 'homebound', 'homeVisit'),
      'ผู้สูงอายุติดบ้านหรือติดเตียง',
    ),
    relatedTo(
      `อสม. ที่ดูแลสมาชิก อสค. และบันทึกว่าสร้าง อสค. แล้ว`,
      countRelated(matched, 'oskMembers', 'osk'),
      'สมาชิก อสค. ',
    ),
  ];
}

/** อสม. who look after a similar number of people aged 35 and over. */
export interface LoadBand {
  /** For the axis. */
  label: string;
  /** For the tooltip: `ดูแล…`. */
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

/**
 * อสม. by how many citizens they screened for every hundred people aged 35+ in their care, those
 * who screened nobody first. `null` when no อสม. in view has both figures.
 */
export function buildCoverageBands(
  records: readonly NcdsRecord[],
  careOf: CareByRecord,
  isRunning: boolean,
): { bands: CoverageBand[]; leftOut: number } | null {
  const bands = [isRunning ? 'ยังไม่คัดกรอง' : 'ไม่ได้คัดกรอง', ...SHARE_BANDS].map((name) => ({
    name,
    volunteers: 0,
  }));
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

/** อสม. of one unit by the village where most of the people they look after live. */
export function groupByVillage(records: readonly NcdsRecord[], careOf: CareByRecord): StageGroup[] {
  const byVillage = new Map<
    string,
    { village: VolunteerCare['village'] | null; rows: NcdsRecord[] }
  >();
  for (const record of records) {
    const village = careOf.get(record)?.village ?? null;
    const code = village ? getVillageCode(village) : UNKNOWN_VILLAGE;
    const entry = byVillage.get(code);
    if (entry) entry.rows.push(record);
    else byVillage.set(code, { village, rows: [record] });
  }
  const inManyTambons = areInManyTambons([...byVillage.values()].flatMap((v) => v.village ?? []));

  return sortVillageGroups(
    [...byVillage].map(([code, { village, rows }]) => ({
      code,
      villageNo: village?.villageNo ?? Infinity,
      name: village ? formatVillageName(village, inManyTambons) : UNKNOWN_VILLAGE_NAME,
      ...summarizeProgress(rows),
    })),
  );
}
