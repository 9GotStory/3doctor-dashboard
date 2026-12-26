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
const LAST_YEAR =
  'ผลของปีก่อนได้จากการเทียบชื่อ ตำบล และปีเกิดระหว่างสองปีงบประมาณ ผู้ที่ชื่อสะกดต่างกันหรือย้ายตำบลจึงแสดงว่าไม่มีผลของปีก่อน';
const PRIORITY =
  'กลุ่มที่ควรคัดกรองก่อน ได้แก่ ผู้ที่ปีก่อนพบความเสี่ยง ผู้ที่มีอายุ 80 ปีขึ้นไป และผู้ที่ติดบ้านหรือติดเตียงซึ่งเดินทางมารับการคัดกรองเองได้ยาก';
const SMALL_GROUP = `กลุ่มที่มีไม่ถึง ${MIN_GROUP} คนแสดงเฉพาะจำนวน เพราะผู้สูงอายุเพียงคนเดียวทำให้สัดส่วนเปลี่ยนไปมาก`;

const describeAge = (budgetYear: string) =>
  `อายุนับจากปี พ.ศ. ${Number(budgetYear) - 1} ลบด้วยปีเกิด และใช้วิธีเดียวกันทั้งสองบัญชี`;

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
    `ต้นทางสรุปว่ามีความเสี่ยง ${formatCount(riskWithoutDimension)} คนโดยไม่ได้ระบุด้านที่พบ หน้านี้จึงนับเป็นผลปกติทุกด้าน`,
  );

function describeRegistry(
  { registry }: ElderlyTotal,
  {
    registryStatus,
    registryUpdatedAt,
  }: Pick<ElderlySummaryResponse, 'registryStatus' | 'registryUpdatedAt'>,
): string[] {
  if (!registry) {
    return [
      `${explainRegistry(registryStatus)} จึงไม่ทราบเพศและกลุ่มศักยภาพ และไม่ทราบหมู่บ้านของผู้ที่คัดกรองแล้ว`,
    ];
  }
  const date = formatDataDateTime(registryUpdatedAt);
  return [
    `เพศ กลุ่มศักยภาพ และหมู่บ้านของผู้ที่คัดกรองแล้วมาจากฐานข้อมูล อสม. (ทะเบียน 3 หมอ)${date ? ` ข้อมูลวันที่ ${date}` : ''} โดยเทียบชื่อ ตำบล และปีเกิด`,
    `ผู้สูงอายุ ${formatCount(countPeople(registry.unmatched))} คนยังเทียบกับฐานข้อมูลนี้ไม่ได้`,
  ];
}

const getMeasuredDays = (total: ElderlyTotal, year: FiscalYearProgress, budgetYear: string) =>
  buildCoverageLine(total, year, budgetYear).filter((point) => point.measured !== undefined);

/** Why there is no line, or what a line of few days means. */
function describeDays(total: ElderlyTotal, year: FiscalYearProgress, budgetYear: string): string {
  if (total.trend === null) {
    return 'ระบบบันทึกความคืบหน้ารายวันเป็นยอดรวมของหน่วยบริการ จึงไม่แสดงกราฟรายวันเมื่อกรองตามตำบล';
  }
  const days = getMeasuredDays(total, year, budgetYear);
  const first = days[0]?.dateLabel;
  if (!first) {
    return year.isRunning
      ? 'ยังไม่มีข้อมูลรายวันของปีงบประมาณนี้ กราฟความคืบหน้าจะแสดงหลังการซิงก์ครั้งถัดไป'
      : 'ไม่มีข้อมูลรายวันของปีงบประมาณนี้ จึงแสดงได้เฉพาะยอดเมื่อสิ้นปี';
  }
  if (days.length > 1) {
    return `ระบบบันทึกข้อมูลรายวันไว้ ${formatCount(days.length)} วัน ตั้งแต่วันที่ ${first}`;
  }
  return `${year.isRunning ? 'ระบบเริ่มบันทึกข้อมูลรายวันเมื่อ' : 'ระบบบันทึกข้อมูลรายวันไว้เฉพาะ'}วันที่ ${first} กราฟจึงมีข้อมูลจริงเพียง 1 วัน`;
}

function describeLastYear(total: ElderlyTotal, isRunning: boolean): string[] {
  const { yearOnYear } = total;
  if (!yearOnYear) return ['ไม่มีข้อมูลของปีก่อน จึงไม่ทราบว่าผู้สูงอายุคนใดเคยพบความเสี่ยง'];
  if (!hasLastYearResults(yearOnYear)) {
    return ['ผู้สูงอายุในพื้นที่ที่เลือกไม่มีผลการคัดกรองของปีก่อน จึงไม่ทราบว่าคนใดเคยพบความเสี่ยง'];
  }
  return [
    LAST_YEAR,
    ...when(
      describeEstimate(total, isRunning) !== null,
      'จำนวนที่คาดว่าจะพบความเสี่ยงถือว่าผู้รอคัดกรองมีผลในสัดส่วนเดียวกับผู้ที่คัดกรองแล้วซึ่งมีผลของปีก่อนแบบเดียวกัน',
    ),
  ];
}

/** Below ความคืบหน้า. Notes without a case stay out, here and in the other two. */
export function buildProgressNotes(
  total: ElderlyTotal,
  data: Pick<ElderlySummaryResponse, 'registryStatus' | 'registryUpdatedAt' | 'budgetYear'>,
  year: FiscalYearProgress,
  { units, withoutUnit, withoutPeople }: ReturnType<typeof buildUnits>,
): string[] {
  const { isRunning } = year;
  const { budgetYear } = data;
  const waits = nameWaitingPeople(isRunning);
  const unknown = countUnknownResults(total);
  const panels = buildCoveragePanels(total);
  const hasDays = getMeasuredDays(total, year, budgetYear).length > 0;
  return [
    WORK,
    ...when(
      unknown > 0,
      `ผู้ที่คัดกรองแล้ว ${formatCount(unknown)} คนมีผลไม่ครบทุกด้าน จึงไม่อยู่ในกลุ่มใดของแถบด้านบน`,
    ),
    ...describeRiskWithoutDimension(total),
    ...when(isRunning && (hasDays || units.length > 1), PACE_NOTE),
    ...when(
      computeScreeningRate(total, year) !== null,
      `อัตราต่อวัน${hasDays ? 'และเส้นประของกราฟ' : ''}ถือว่างานกระจายเท่ากันทุกวัน และไม่ใช่เป้าหมายที่ทางการกำหนด`,
    ),
    describeDays(total, year, budgetYear),
    ...when(units.length > 1, 'สัดส่วนที่คัดกรองแล้วคิดจากผู้สูงอายุทั้งหมดในบัญชีของหน่วยบริการนั้น'),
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
    ...when(total.waiting > 0, `${PRIORITY} ผู้สูงอายุหนึ่งคนอาจอยู่ได้หลายกลุ่ม แต่ยอดรวมนับเพียงครั้งเดียว`),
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
      `เทียบเพศหญิงกับเพศชายเฉพาะด้านที่แต่ละเพศมีผู้ที่ทราบผลตั้งแต่ ${MIN_GROUP} คนขึ้นไป`,
    ),
    ...when(
      unknown > 0,
      `การเทียบเพศหญิงกับเพศชายไม่รวมผู้ที่ไม่ทราบเพศ ซึ่งมีไม่เกิน ${formatCount(unknown)} คนในแต่ละด้าน`,
    ),
  ];
}

/** Of the figures per service unit, which stand on the page from two units on. */
function describeResultUnits(units: ElderlyResultsResponse['units']): string[] {
  const { units: known, withoutUnit } = buildUnitRisks(units);
  if (known.length < 2) return [];
  return [
    ...when(
      known.some((unit) => unit.isSmall),
      `หน่วยบริการที่ทราบผลไม่ถึง ${MIN_UNIT} คนอยู่ท้ายสุดและไม่ลงสี เพราะมีจำนวนน้อยเกินกว่าจะเทียบกับแห่งอื่น`,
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
    `การบันทึกผลของ อสม. นับเฉพาะ ${who} และนับเฉพาะผู้สูงอายุที่ทราบผล`,
    ...when(
      uniform.normal.volunteers + uniform.risk.volunteers > 0,
      'ผลที่เหมือนกันทุกคนอาจตรงกับสภาพจริงของผู้สูงอายุกลุ่มนั้น หรืออาจเกิดจากวิธีคัดกรองและวิธีบันทึก จึงควรทบทวนร่วมกับหน่วยบริการก่อนนำผลของแต่ละหน่วยบริการมาเปรียบเทียบกัน',
    ),
    'อสม. ที่คัดกรองไม่ถึง 10 คนไม่มีทางอยู่ในช่วงร้อยละ 1–10 และ 91–99 สองช่วงนี้จึงมักมีน้อยกว่าช่วงอื่น',
    ...when(
      groups.length > 0 && others > 0,
      `หน่วยบริการ ${formatCount(others)} แห่งไม่มี อสม. ที่บันทึกผลเหมือนกันทุกคน จึงไม่อยู่ในกราฟรายหน่วยบริการ`,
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
    `ข้อมูลต้นทางระบุเพียงด้านที่ 1 ถึงด้านที่ ${ELDERLY_DIMENSIONS.length} ชื่อด้านในหน้านี้เป็นชื่อที่ สสอ.สอง กำหนด`,
    'สัดส่วนที่พบความเสี่ยงคิดจากผู้ที่คัดกรองแล้วและทราบผลของด้านนั้น',
    ...when(
      partly > 0,
      `ผู้ที่คัดกรองแล้ว ${formatCount(partly)} คนไม่พบความเสี่ยงในด้านที่ทราบผล แต่ทราบผลไม่ครบทุกด้าน จึงไม่นับในจำนวนด้านที่พบความเสี่ยง`,
    ),
    ...(summary ? describeRiskWithoutDimension(summary) : []),
    ...when(
      isRunning && riskCounts.threeOrMore > 0,
      'ผู้ที่พบความเสี่ยงตั้งแต่ 3 ด้านขึ้นไปควรได้รับการประเมินซ้ำที่หน่วยบริการก่อนผู้อื่น',
    ),
    ...describeSexGaps(results, registryStatus),
    describeAge(budgetYear),
    ...(details.some((detail) => detail.sinceLastYear)
      ? [LAST_YEAR, 'การเทียบผลกับปีก่อนนับเฉพาะผู้ที่ทราบผลของด้านนั้นทั้งสองปี']
      : ['ไม่มีข้อมูลของปีก่อน จึงไม่เทียบผลกับปีก่อน']),
    ...describeResultUnits(units),
    ...when(
      dimensions.some(({ risk }) => isFew(risk)) ||
        details.some(({ ageBands }) => ageBands.some((counts) => isFew(countKnown(counts)))) ||
        units.some((unit) => unit.dimensions.some((counts) => isFew(countKnown(counts)))),
      SMALL_GROUP,
    ),
    ...describeRecords(results, units),
    'ข้อมูลที่ได้รับไม่ได้ระบุว่าผู้ที่พบความเสี่ยงได้รับการประเมินซ้ำหรือส่งต่อแล้วหรือไม่',
  ];
}

/** Below รายชื่อและใบงาน: what to know before relying on the lists. */
export function buildListNotes(
  total: ElderlyTotal,
  data: Pick<ElderlySummaryResponse, 'registryStatus' | 'registryUpdatedAt' | 'budgetYear'>,
  isRunning: boolean,
): string[] {
  const { quality, registry } = total;
  return [
    PRIORITY,
    `รายการของ อสม. เรียงจากผู้ที่มีผู้สูงอายุซึ่งควรคัดกรองก่อนมากที่สุด ส่วนรายหมู่บ้านเรียงจากแห่งที่มี${nameWaitingPeople(isRunning)}มากที่สุด`,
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
          `ฐานข้อมูล อสม. มีผู้ที่อายุ 60 ปีขึ้นไป ${formatCount(registry.aged60)} คน ในจำนวนนี้ ${formatCount(registry.notListed)} คนไม่พบชื่อในบัญชีทั้งสอง`,
        ]
      : []),
    'ผู้ใช้ระดับอำเภอเห็นรายชื่อของทุกหน่วยบริการ ส่วนผู้ใช้ของหน่วยบริการเห็นรายชื่อของหน่วยบริการตนเองเท่านั้น หน้านี้และไฟล์ Excel ไม่มีเลขประจำตัวประชาชน',
  ];
}
