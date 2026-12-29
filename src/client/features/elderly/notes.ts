import { ELDERLY_DIMENSIONS, MIN_COMPARED_PEOPLE } from '@shared/index';
import type { ElderlyResultsResponse, ElderlySummaryResponse } from '@/types/api';
import { formatCount, formatDataDateTime, joinThaiList } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { PACE_NOTE } from '@/features/report/pace-legend';
import { when } from '@/features/report/when';
import { buildCoveragePanels, countUnknownResults, MIN_GROUP } from './group-coverage';
import { describeEstimate, explainRegistry, hasLastYearResults } from './priority';
import {
  buildCoverageLine,
  computeScreeningRate,
  countPeople,
  nameWaitingPeople,
  type ElderlyTotal,
} from './progress';
import { buildUniformGroups } from './record-spread';
import { buildUnitRisks, MIN_UNIT } from './result-units';
import { countKnown, countWithResult, type ResultsTotal } from './results';
import type { buildUnits } from './units';

const WORK = 'อสม. คัดกรองสุขภาพผู้สูงอายุ 9 ด้าน และบันทึกผลแต่ละด้านว่าปกติหรือเสี่ยง';
/** How a person is found in another list or in the registry (ADR-0029). */
const MATCHED_BY = 'ชื่อ ตำบล เลขประจำตัวประชาชน 8 หลักแรก และวันเดือนปีเกิดเท่าที่ต้นทางมี';
const LAST_YEAR = `ผลของปีก่อนเทียบจาก${MATCHED_BY} ผู้ที่สะกดชื่อต่างกันหรือย้ายตำบลจึงแสดงว่าไม่มีผลของปีก่อน`;
const PRIORITY = 'กลุ่มที่ควรคัดกรองก่อน ได้แก่ ผู้ที่ปีก่อนพบความเสี่ยง ผู้ที่มีอายุ 80 ปีขึ้นไป และผู้ที่ติดบ้านหรือติดเตียง';
const SMALL_GROUP = `กลุ่มที่มีไม่ถึง ${MIN_GROUP} คนแสดงเฉพาะจำนวน เพราะคนเดียวก็ทำให้สัดส่วนเปลี่ยนมาก`;

const describeAge = (budgetYear: string) => `อายุนับจากปี พ.ศ. ${Number(budgetYear) - 1} ลบด้วยปีเกิด`;

function describeRepeats(total: ElderlyTotal): string[] {
  const { repeatedScreened, repeatedWaiting, onBothLists } = total.quality;
  const repeats = [
    ...when(repeatedScreened > 0, `บัญชีที่คัดกรองแล้วมีชื่อซ้ำ ${formatCount(repeatedScreened)} รายการ`),
    ...when(repeatedWaiting > 0, `บัญชีรอคัดกรองมีชื่อซ้ำ ${formatCount(repeatedWaiting)} รายการ`),
    ...when(onBothLists > 0, `มี ${formatCount(onBothLists)} คนที่อยู่ในทั้งสองบัญชี`),
  ];
  return when(
    repeats.length > 0,
    `${joinThaiList(repeats)} ยอดรวม ${formatCount(countPeople(total))} คนจึงอาจสูงกว่าจำนวนคนจริงเล็กน้อย`,
  );
}

const describeRiskWithoutDimension = ({ quality: { riskWithoutDimension } }: ElderlyTotal) =>
  when(
    riskWithoutDimension > 0,
    `ต้นทางสรุปว่า ${formatCount(riskWithoutDimension)} คนมีความเสี่ยงแต่ไม่ได้ระบุด้าน หน้านี้จึงนับเป็นผลปกติทุกด้าน`,
  );

function describeRegistry(
  { registry }: ElderlyTotal,
  {
    registryStatus,
    registryUpdatedAt,
  }: Pick<ElderlySummaryResponse, 'registryStatus' | 'registryUpdatedAt'>,
): string[] {
  if (!registry) {
    return [`${explainRegistry(registryStatus)} จึงไม่ทราบเพศ กลุ่มศักยภาพ และหมู่บ้านของผู้ที่บัญชีไม่ระบุหมู่ที่`];
  }
  const date = formatDataDateTime(registryUpdatedAt);
  return [
    `เพศและกลุ่มศักยภาพมาจากฐานข้อมูล อสม. (ทะเบียน 3 หมอ)${date ? ` ข้อมูลวันที่ ${date}` : ''} โดยเทียบ${MATCHED_BY}`,
    'หมู่บ้านมาจากบัญชีคัดกรอง หากบัญชีไม่ระบุหมู่ที่ จะใช้หมู่บ้านจากฐานข้อมูลนี้',
    `ผู้สูงอายุ ${formatCount(countPeople(registry.unmatched))} คนยังเทียบกับฐานข้อมูลนี้ไม่ได้`,
  ];
}

const getMeasuredDays = (total: ElderlyTotal, year: FiscalYearProgress, budgetYear: string) =>
  buildCoverageLine(total, year, budgetYear).filter((point) => point.measured !== undefined);

/** Why there is no line, or what a line of few days means. */
function describeDays(total: ElderlyTotal, year: FiscalYearProgress, budgetYear: string): string {
  if (total.trend === null) {
    return 'ยอดรายวันบันทึกเป็นรายหน่วยบริการ จึงไม่มีกราฟรายวันเมื่อกรองตามตำบล';
  }
  const days = getMeasuredDays(total, year, budgetYear);
  const first = days[0]?.dateLabel;
  if (!first) {
    return year.isRunning
      ? 'ยังไม่มีข้อมูลรายวันของปีงบประมาณนี้ กราฟจะแสดงหลังการซิงก์ครั้งถัดไป'
      : 'ไม่มีข้อมูลรายวันของปีงบประมาณนี้ จึงแสดงเฉพาะยอดเมื่อสิ้นปี';
  }
  if (days.length > 1) {
    return `กราฟรายวันมีข้อมูล ${formatCount(days.length)} วัน ตั้งแต่วันที่ ${first}`;
  }
  return `กราฟรายวันมีข้อมูลเพียง 1 วัน คือวันที่ ${first}`;
}

function describeLastYear(total: ElderlyTotal, isRunning: boolean): string[] {
  const { yearOnYear } = total;
  if (!yearOnYear) return ['ไม่มีข้อมูลของปีก่อน จึงไม่ทราบว่าผู้สูงอายุคนใดเคยพบความเสี่ยง'];
  if (!hasLastYearResults(yearOnYear)) {
    return ['พื้นที่ที่เลือกไม่มีผลของปีก่อน จึงไม่ทราบว่าผู้สูงอายุคนใดเคยพบความเสี่ยง'];
  }
  return [
    LAST_YEAR,
    ...when(
      describeEstimate(total, isRunning) !== null,
      'จำนวนที่คาดว่าจะพบความเสี่ยงคิดจากสัดส่วนที่พบในผู้ที่คัดกรองแล้วซึ่งมีผลของปีก่อนแบบเดียวกัน',
    ),
  ];
}

/** Below ความคืบหน้า. Notes without a case stay out, here and in the other two. */
export function buildProgressNotes(
  total: ElderlyTotal,
  data: Pick<ElderlySummaryResponse, 'registryStatus' | 'registryUpdatedAt' | 'budgetYear'>,
  year: FiscalYearProgress,
  { units, onlyUnitCode, withoutUnit, withoutPeople }: ReturnType<typeof buildUnits>,
): string[] {
  const { isRunning } = year;
  const { budgetYear } = data;
  const comparesUnits = units.length > 0 && onlyUnitCode === undefined;
  const waits = nameWaitingPeople(isRunning);
  const unknown = countUnknownResults(total);
  const panels = buildCoveragePanels(total);
  const hasDays = getMeasuredDays(total, year, budgetYear).length > 0;
  return [
    WORK,
    ...when(unknown > 0, `ผู้ที่คัดกรองแล้ว ${formatCount(unknown)} คนมีผลไม่ครบทุกด้าน จึงไม่อยู่ในกลุ่มใด`),
    ...describeRiskWithoutDimension(total),
    ...when(isRunning && (hasDays || comparesUnits), PACE_NOTE),
    ...when(
      computeScreeningRate(total, year) !== null,
      `อัตราต่อวัน${hasDays ? 'และเส้นประของกราฟ' : ''}ถือว่างานกระจายเท่ากันทุกวัน ไม่ใช่เป้าหมายที่ทางการกำหนด`,
    ),
    describeDays(total, year, budgetYear),
    ...when(comparesUnits, 'สัดส่วนที่คัดกรองแล้วคิดจากผู้สูงอายุในบัญชีของหน่วยบริการนั้น'),
    ...when(
      withoutUnit > 0,
      `ผู้สูงอายุ ${formatCount(withoutUnit)} คนยังระบุหน่วยบริการไม่ได้ จึงไม่อยู่ในผลงานรายหน่วยบริการ`,
    ),
    ...when(
      withoutPeople.length > 0,
      `บัญชีของปีงบประมาณ ${budgetYear} ไม่มีชื่อผู้สูงอายุของ ${joinThaiList(withoutPeople)}`,
    ),
    ...when(
      total.withoutVolunteer > 0,
      `${waits} ${formatCount(total.withoutVolunteer)} คนไม่มีชื่อ อสม. หรือหน่วยบริการในบัญชี จึงไม่อยู่ในกราฟของ อสม.`,
    ),
    ...when(total.waiting > 0, `${PRIORITY} หนึ่งคนอยู่ได้หลายกลุ่ม แต่ยอดรวมนับครั้งเดียว`),
    ...describeLastYear(total, isRunning),
    describeAge(budgetYear),
    ...describeRegistry(total, data),
    ...panels.flatMap(({ by, groups, note }) =>
      groups.length > 0 && note ? [`กราฟตาม${by}${note}`] : [],
    ),
    ...when(
      panels.some(({ groups }) => groups.some((group) => group.percent === null)),
      SMALL_GROUP,
    ),
    ...describeRepeats(total),
  ];
}

/** Of women and men, in every dimension. */
function describeSexGaps(
  { details, dimensions }: ResultsTotal,
  registryStatus: ElderlyResultsResponse['registryStatus'],
): string[] {
  const known = details.flatMap(({ sex }, i) => {
    const all = dimensions[i];
    if (!sex || !all || all.risk === 0) return [];
    const [women, men] = [countKnown(sex.female), countKnown(sex.male)];
    return [{ fewest: Math.min(women, men), unknown: countKnown(all) - women - men }];
  });
  if (details.every(({ sex }) => !sex)) {
    return [`${explainRegistry(registryStatus)} จึงไม่เทียบเพศหญิงกับเพศชาย`];
  }
  const compared = known.filter(({ fewest }) => fewest >= MIN_GROUP);
  const unknown = Math.max(0, ...compared.map((counts) => counts.unknown));
  return [
    ...when(
      compared.length < known.length,
      `เทียบเพศหญิงกับเพศชายเฉพาะด้านที่แต่ละเพศมีผู้ทราบผลตั้งแต่ ${MIN_GROUP} คนขึ้นไป`,
    ),
    ...when(unknown > 0, `การเทียบเพศไม่รวมผู้ที่ไม่ทราบเพศ ซึ่งมีไม่เกิน ${formatCount(unknown)} คนในแต่ละด้าน`),
  ];
}

/** Of the figures per service unit, which stand on the page from two units on. */
function describeResultUnits(units: ElderlyResultsResponse['units']): string[] {
  const { units: known, withoutUnit } = buildUnitRisks(units);
  if (known.length < 2) return [];
  return [
    ...when(
      known.some((unit) => unit.isSmall),
      `หน่วยบริการที่ทราบผลไม่ถึง ${MIN_UNIT} คนไม่ลงสี เพราะน้อยเกินกว่าจะเทียบกับแห่งอื่น`,
    ),
    ...when(
      withoutUnit > 0,
      `ผู้ที่คัดกรองแล้ว ${formatCount(withoutUnit)} คนไม่ทราบหน่วยบริการ จึงไม่อยู่ในความเสี่ยงรายหน่วยบริการ`,
    ),
  ];
}

/** How the อสม. recorded the results, and why one result for everyone is only a reason to look again. */
function describeRecords(
  { screeners: { compared, uniform } }: ResultsTotal,
  units: ElderlyResultsResponse['units'],
): string[] {
  const who = `อสม. ที่คัดกรองตั้งแต่ ${MIN_COMPARED_PEOPLE} คนขึ้นไป`;
  if (compared === 0) return [`ไม่มี ${who} จึงไม่แสดงการบันทึกผลของ อสม.`];
  const { groups, others } = buildUniformGroups(units);
  return [
    `การบันทึกผลของ อสม. นับเฉพาะ ${who} และเฉพาะผู้สูงอายุที่ทราบผล`,
    ...when(
      uniform.normal.volunteers + uniform.risk.volunteers > 0,
      'ผลที่เหมือนกันทุกคนอาจตรงกับความจริงหรือเกิดจากวิธีคัดกรองและบันทึก จึงควรทบทวนกับหน่วยบริการก่อนเปรียบเทียบผล',
    ),
    'อสม. ที่คัดกรองไม่ถึง 10 คนไม่มีทางอยู่ในช่วงร้อยละ 1–10 และ 91–99 สองช่วงนี้จึงมักมีน้อย',
    ...when(
      groups.length > 0 && others > 0,
      `หน่วยบริการ ${formatCount(others)} แห่งไม่อยู่ในกราฟ เพราะไม่มี อสม. ที่บันทึกผลเหมือนกันทุกคน`,
    ),
  ];
}

const isFew = (count: number) => count > 0 && count < MIN_GROUP;

/** Below ผลการคัดกรอง. */
export function buildResultsNotes(
  results: ResultsTotal,
  { units, registryStatus, budgetYear }: Omit<ElderlyResultsResponse, 'total' | 'updatedAt'>,
  /** Of the whole page; `null` when its lists are empty. */
  summary: ElderlyTotal | null,
  isRunning: boolean,
): string[] {
  const { screened, riskCounts, details, dimensions } = results;
  const partly = screened - countWithResult(riskCounts);
  return [
    WORK,
    `สสอ.สอง เป็นผู้กำหนดชื่อด้านในหน้านี้ เพราะต้นทางระบุเพียงด้านที่ 1 ถึงด้านที่ ${ELDERLY_DIMENSIONS.length}`,
    'สัดส่วนที่พบความเสี่ยงคิดจากผู้ที่ทราบผลของด้านนั้น',
    ...when(
      partly > 0,
      `ผู้ที่คัดกรองแล้ว ${formatCount(partly)} คนทราบผลไม่ครบทุกด้านและยังไม่พบความเสี่ยง จึงไม่นับในจำนวนด้านที่พบความเสี่ยง`,
    ),
    ...(summary ? describeRiskWithoutDimension(summary) : []),
    ...when(
      isRunning && riskCounts.threeOrMore > 0,
      'ผู้ที่พบความเสี่ยงตั้งแต่ 3 ด้านขึ้นไปควรได้รับการประเมินซ้ำที่หน่วยบริการก่อน',
    ),
    ...describeSexGaps(results, registryStatus),
    describeAge(budgetYear),
    ...(details.some((detail) => detail.sinceLastYear)
      ? [LAST_YEAR, 'การเทียบกับปีก่อนนับเฉพาะผู้ที่ทราบผลของด้านนั้นทั้งสองปี']
      : ['ไม่มีข้อมูลของปีก่อน จึงไม่เทียบผลกับปีก่อน']),
    ...describeResultUnits(units),
    ...when(
      dimensions.some(({ risk }) => isFew(risk)) ||
        details.some(({ ageBands }) => ageBands.some((counts) => isFew(countKnown(counts)))) ||
        units.some((unit) => unit.dimensions.some((counts) => isFew(countKnown(counts)))),
      SMALL_GROUP,
    ),
    ...describeRecords(results, units),
    'ข้อมูลไม่ได้ระบุว่าผู้ที่พบความเสี่ยงได้รับการประเมินซ้ำหรือส่งต่อแล้วหรือไม่',
  ];
}

/** Below รายชื่อและใบงาน: what to know before relying on the lists. */
export function buildListNotes(
  total: ElderlyTotal,
  data: Pick<ElderlySummaryResponse, 'registryStatus' | 'registryUpdatedAt' | 'budgetYear'>,
): string[] {
  const { quality, registry } = total;
  return [
    PRIORITY,
    describeAge(data.budgetYear),
    LAST_YEAR,
    ...describeRepeats(total),
    ...when(
      quality.withoutUnit > 0,
      `ผู้ที่คัดกรองแล้ว ${formatCount(quality.withoutUnit)} คนยังระบุหน่วยบริการไม่ได้ จึงไม่อยู่ในรายชื่อของหน่วยบริการใด`,
    ),
    ...describeRiskWithoutDimension(total),
    ...when(
      quality.withoutDimensionResult > 0,
      `ผู้ที่คัดกรองแล้ว ${formatCount(quality.withoutDimensionResult)} คนมีบางด้านที่ไม่ทราบผล`,
    ),
    ...describeRegistry(total, data),
    ...(registry
      ? [
          `ผู้ที่มีอายุ 60 ปีขึ้นไปในฐานข้อมูล อสม. ${formatCount(registry.notListed)} จาก ${formatCount(registry.aged60)} คนไม่มีชื่อในบัญชีคัดกรอง`,
        ]
      : []),
    'ผู้ใช้ของหน่วยบริการเห็นเฉพาะรายชื่อของหน่วยบริการตนเอง หน้านี้และไฟล์ Excel ไม่มีเลขประจำตัวประชาชน',
  ];
}
