/** The six NCDs items in the order of the source columns: self-screening, then the five roles. */
export const NCDS_STATUS_COLUMNS = [
  'สถานะการคัดกรองตนเอง',
  'สถานะการคัดกรองประชาชนกลุ่มเป้าหมาย 35 ปีขึ้นไป',
  'สถานะการให้คำแนะนำประชาชนในการปรับเปลี่ยนพฤติกรรมสุขภาพ',
  'สถานะการสร้างอาสาสมัครประจำครอบครัว (อสค.)',
  'สถานะการติดตามเยี่ยมบ้านร่วมกับเจ้าหน้าที่',
  'สถานะการร่วมกิจกรรมรณรงค์แก้ไขปัญหา NCDs ในชุมชน',
] as const;

/** ขั้นของงาน (GLOSSARY.md), from not started to all six done. */
export const NCDS_STAGES = [
  'notStarted',
  'selfPending',
  'citizensPending',
  'advicePending',
  'partial',
  'complete',
] as const;
export type NcdsStage = (typeof NCDS_STAGES)[number];

/**
 * Whether a source status means "done". The source writes `ดำเนินการสำเร็จ`, sometimes followed by
 * a head count such as `(3 คน)`; the other values are older forms.
 */
export function isStatusDone(value: unknown): boolean {
  const status = String(value ?? '').trim();
  return status.startsWith('ดำเนินการสำเร็จ') || ['ผ่าน', 'done', 'true', '1'].includes(status);
}

/** The head count in a status such as `ดำเนินการสำเร็จ (1,005 คน)`, or `null` when it states none. */
export function readStatusHeadCount(value: unknown): number | null {
  const match = /\(([\d,]+)\s*คน\)/.exec(String(value ?? ''));
  return match?.[1] ? Number(match[1].replaceAll(',', '')) : null;
}

/** Done or not for each item, in the order of `NCDS_STATUS_COLUMNS`. */
export function readNcdsItems(record: Readonly<Record<string, unknown>>): boolean[] {
  return NCDS_STATUS_COLUMNS.map((column) => isStatusDone(record[column]));
}

export function getNcdsStage(items: readonly boolean[]): NcdsStage {
  const [self, citizens, advice] = items;
  if (!items.includes(true)) return 'notStarted';
  if (!items.includes(false)) return 'complete';
  // Also takes someone who did a later item without either screening: self-screening comes next
  if (!self) return 'selfPending';
  if (!citizens) return 'citizensPending';
  if (!advice) return 'advicePending';
  return 'partial';
}

/** งานที่ควรทำต่อ: the position of the first item not done, or `null` when all six are done. */
export function getNextNcdsItem(items: readonly boolean[]): number | null {
  const next = items.indexOf(false);
  return next === -1 ? null : next;
}
