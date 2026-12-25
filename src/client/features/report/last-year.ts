import { formatCount } from '@/features/overview/format';

export interface LastYearEnd {
  budgetYear: string;
  total: number;
  complete: number;
  completeStillListed: number;
  completeNotStarted: number;
}

/** What became of those who did every item by the end of the fiscal year before `budgetYear`. */
export function describeLastYearEnd(
  last: LastYearEnd,
  budgetYear: string,
  isRunning: boolean,
  /** `start` = the verb for beginning this work, such as `เริ่มงาน`. */
  { itemCount, start }: { itemCount: number; start: string },
): string {
  const lead = `เมื่อสิ้นปีงบประมาณ ${last.budgetYear} `;
  if (last.complete === 0) return `${lead}ไม่มี อสม. คนใดทำครบทั้ง ${itemCount} รายการ`;

  const year = isRunning ? 'ปีนี้' : `ปีงบประมาณ ${budgetYear} `;
  const done = `${lead}อสม. ${formatCount(last.complete)} คน จาก ${formatCount(last.total)} คน ทำครบทั้ง ${itemCount} รายการ`;
  if (last.completeStillListed === 0) return `${done} แต่ไม่มีผู้ใดอยู่ในบัญชีของ${year}`.trimEnd();

  const listed = `${done} ในจำนวนนี้${isRunning ? 'ยัง' : ''}อยู่ในบัญชีของ${year.trimEnd()} ${formatCount(last.completeStillListed)} คน`;
  if (last.completeNotStarted === 0) return `${listed} และทุกคน${start}แล้ว`;
  const idle = `และมี ${formatCount(last.completeNotStarted)} คนที่`;
  return isRunning ? `${listed} ${idle}ปีนี้ยังไม่ได้${start}` : `${listed} ${idle}ไม่ได้${start}ในปีนั้น`;
}
