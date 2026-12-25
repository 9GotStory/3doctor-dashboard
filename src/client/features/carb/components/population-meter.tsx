import { formatCount, formatDataDateTime, keepWords } from '@/features/overview/format';

/** Citizens counted against ประชากรในพื้นที่รับผิดชอบ: a base to compare with, never a target. */
export function PopulationMeter({
  counted,
  countedLastYear,
  population,
  previousYear,
  registryUpdatedAt,
  isRunning,
}: {
  counted: number;
  /** `null` = the year before states no number. */
  countedLastYear: number | null;
  /** Above 0. */
  population: number;
  previousYear: string;
  registryUpdatedAt: string | null;
  isRunning: boolean;
}) {
  const percentOf = (count: number) => ((count / population) * 100).toFixed(1);
  const share = (counted / population) * 100;
  const date = formatDataDateTime(registryUpdatedAt);
  return (
    <>
      <p className="mt-2 text-[15px]">
        {keepWords(`ประชาชนได้รับการนับคาร์บ${isRunning ? 'แล้ว' : ''}`)}{' '}
        <b className="font-semibold">{keepWords(`${formatCount(counted)} คน`)}</b>{' '}
        จากประชากรในทะเบียน 3 หมอ{' '}
        <b className="font-semibold">{keepWords(`${formatCount(population)} คน`)}</b> คิดเป็น
        <b className="font-semibold">{keepWords(`ร้อยละ ${percentOf(counted)}`)}</b>
      </p>
      <span aria-hidden="true" className="my-2 block h-3 max-w-xl rounded-full bg-kram-track">
        <span
          className="block h-full rounded-full bg-kram-fill"
          style={{ width: `${Math.min(share, 100)}%`, minWidth: counted > 0 ? 4 : undefined }}
        />
      </span>
      {countedLastYear !== null && (
        <p className="text-[15px]">
          {keepWords(
            `ตลอดปีงบประมาณ ${previousYear} นับได้ ${formatCount(countedLastYear)} คน หรือร้อยละ ${percentOf(countedLastYear)} ของประชากรจำนวนเดียวกัน`,
          )}
        </p>
      )}
      <p className="mt-1 max-w-[95ch] text-sm text-kram-soft">
        ใช้ประชากรเป็นฐานเทียบเท่านั้น ไม่ใช่เป้าหมาย
        {date && ` ข้อมูลทะเบียน 3 หมอล่าสุดเมื่อวันที่ ${date}`}
        {!isRunning && ' ทะเบียนนี้เป็นข้อมูลปัจจุบัน ไม่ใช่ข้อมูลของปีงบประมาณที่เลือก'}
        {Math.max(counted, countedLastYear ?? 0) > population &&
          ' ทะเบียนยังไม่ครบทุกคน สัดส่วนจึงเกินร้อยละ 100 ได้'}
      </p>
    </>
  );
}
