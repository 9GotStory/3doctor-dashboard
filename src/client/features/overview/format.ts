import { SYNC_NAMES } from '@/lib/sync-names';
import type { DashboardOverviewResponse } from '@/types/api';

export const BUDDHIST_ERA_OFFSET = 543;

export const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

export const NO_DATA_LABEL = 'ไม่มีข้อมูล';

/** Formats an API percentage; `null` means no rows exist, which must never read as 0%. */
export function formatPercent(value: number | null): string {
  return value === null ? NO_DATA_LABEL : `${value}%`;
}

/** Whole percent for tight rows, without turning "almost done" into 100% or "a little" into 0%. */
export function formatShortPercent(value: number): string {
  if (value > 0 && value < 1) return '<1%';
  if (value > 99 && value < 100) return '>99%';
  return `${Math.round(value)}%`;
}

/** For a sentence, without turning a little into 0 or almost all into 100. */
export function describeShare(percent: number): string {
  if (percent > 0 && percent < 0.05) return 'ไม่ถึงร้อยละ 0.1';
  if (percent < 100 && percent.toFixed(1) === '100.0') return 'มากกว่าร้อยละ 99.9';
  return `ร้อยละ ${percent.toFixed(1)}`;
}

/** The same with a percent sign, for labels, keys and bars. */
export function formatShare(percent: number): string {
  if (percent > 0 && percent < 0.05) return '<0.1%';
  if (percent < 100 && percent.toFixed(1) === '100.0') return '>99.9%';
  return `${percent.toFixed(1)}%`;
}

export const formatCount = (value: number) => value.toLocaleString('th-TH');

/**
 * Keeps compounds that a browser would split, such as คัด|กรอง, on one line (U+2060), and a number
 * beside the word it belongs to.
 */
export function keepWords(text: string): string {
  return text
    .replaceAll('คัดกรอง', 'คัด\u2060กรอง')
    .replaceAll('นับคาร์บ', 'นับ\u2060คาร์บ')
    .replaceAll('ปีงบประมาณ', 'ปี\u2060งบ\u2060ประมาณ')
    .replaceAll('ร้อยละ', 'ร้อย\u2060ละ')
    .replaceAll('ผู้ป่วย', 'ผู้\u2060ป่วย')
    .replaceAll('เบาหวาน', 'เบา\u2060หวาน')
    .replaceAll('ผู้สูงอายุ', 'ผู้\u2060สูง\u2060อายุ')
    .replaceAll('ต่ำกว่า', 'ต่ำ\u2060กว่า')
    .replaceAll('ผู้ดูแล', 'ผู้\u2060ดูแล')
    .replaceAll('ใกล้เคียง', 'ใกล้\u2060เคียง')
    .replaceAll('อย่างไรก็ตาม', 'อย่าง\u2060ไร\u2060ก็\u2060ตาม')
    .replaceAll('วันละ', 'วัน\u2060ละ')
    .replaceAll('สัปดาห์ละ', 'สัปดาห์\u2060ละ')
    .replaceAll('ความเสี่ยง', 'ความ\u2060เสี่ยง')
    .replaceAll('รับผิดชอบ', 'รับ\u2060ผิด\u2060ชอบ')
    .replaceAll('ปีก่อน', 'ปี\u2060ก่อน')
    .replaceAll('ประจำวัน', 'ประจำ\u2060วัน')
    .replaceAll('เยี่ยมบ้าน', 'เยี่ยม\u2060บ้าน')
    .replaceAll('ร่วมรณรงค์', 'ร่วม\u2060รณรงค์')
    .replaceAll('ความจำ', 'ความ\u2060จำ')
    .replaceAll('ผู้ใด', 'ผู้\u2060ใด')
    .replaceAll('สารอาหาร', 'สาร\u2060อาหาร')
    .replaceAll('หลังคาเรือน', 'หลัง\u2060คา\u2060เรือน')
    .replaceAll('3 หมอ', '3\u00a0หมอ')
    .replaceAll(/ละ (?=\d)/g, 'ละ\u00a0')
    .replaceAll(/คนที่ (?=\d)/g, 'คน\u2060ที่\u00a0')
    .replaceAll(/(\d) (คน|แห่ง|วัน|ปี)/g, '$1\u00a0$2');
}

/** Thai runs on without spaces, but Latin letters, digits, quotes, `ต.` and `อสม.` need one before them. */
export function padStart(text: string): string {
  return /^(?:[A-Za-z0-9“]|ต\.|อสม\.)/.test(text) ? ` ${text}` : text;
}

/** `กและข`, or `ก ข และค`. Two items with a space or Latin text inside keep the space as well. */
export function joinThaiList(items: readonly string[]): string {
  if (items.length === 2 && items.every((item) => !/[\s\w.“”]/.test(item)))
    return items.join('และ');
  return items.length > 1
    ? `${items.slice(0, -1).join(' ')} และ${padStart(items.at(-1) ?? '')}`
    : (items[0] ?? '');
}

/** Thai runs on without spaces, but Latin letters and digits need one before the next Thai word. */
export function padLatinEnd(text: string): string {
  return /[A-Za-z0-9.]$/.test(text) ? `${text} ` : text;
}

/** Reads a stored sync time, `DD/MM/YYYY_BE HH:mm[:ss]` or ISO 8601, as Thai calendar parts. */
function parseDataDateTime(value: string | null): { date: string; time: string } | null {
  if (!value) return null;
  const thai = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})/.exec(value.trim());
  if (thai) {
    const month = THAI_SHORT_MONTHS[Number(thai[2]) - 1];
    if (!month) return null;
    return { date: `${Number(thai[1])} ${month} ${thai[3]}`, time: `${thai[4]}.${thai[5]}` };
  }
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return null;
  const ict = new Date(ms + 7 * 60 * 60 * 1000);
  const [hour, minute] = ict.toISOString().slice(11, 16).split(':');
  return {
    date: `${ict.getUTCDate()} ${THAI_SHORT_MONTHS[ict.getUTCMonth()]} ${ict.getUTCFullYear() + BUDDHIST_ERA_OFFSET}`,
    time: `${hour}.${minute}`,
  };
}

export function formatDataDateTime(value: string | null): string | null {
  const parsed = parseDataDateTime(value);
  return parsed && `${parsed.date} เวลา ${parsed.time} น.`;
}

const MODULE_NAMES = [
  ['ncds', SYNC_NAMES.NCDS],
  ['carb', SYNC_NAMES.CARB],
  ['elderlyWait', SYNC_NAMES.ELDERLY_WAIT],
  ['elderlyOk', SYNC_NAMES.ELDERLY_OK],
] as const;

/**
 * One sentence per exception to "data as of <latest date>": modules from an earlier day, and
 * modules without data. Empty when all four are equally new.
 */
export function describeDataDates(
  moduleUpdatedAt: DashboardOverviewResponse['moduleUpdatedAt'],
  latest: string,
): string[] {
  const latestDate = parseDataDateTime(latest)?.date;
  const older = MODULE_NAMES.flatMap(([key, name]) => {
    const date = parseDataDateTime(moduleUpdatedAt[key])?.date;
    return date && date !== latestDate ? [`ข้อมูล${padThai(name)}เป็นของวันที่ ${date}`] : [];
  });
  const missing = MODULE_NAMES.filter(([key]) => moduleUpdatedAt[key] === null);
  return missing.length === 0
    ? older
    : [...older, `ยังไม่มีข้อมูล${padThai(joinThaiList(missing.map(([, name]) => name)))}ในปีงบประมาณนี้`];
}

/** Spaces around Latin letters and digits that meet Thai text. */
function padThai(text: string): string {
  return padStart(padLatinEnd(text));
}
