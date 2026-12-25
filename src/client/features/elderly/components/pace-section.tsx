import { lazy, useMemo } from 'react';
import { describeShare, formatCount, keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { formatRates } from '@/features/report/daily-rate';
import { LazyChart } from '@/features/report/lazy-chart';
import { useIsMobile } from '@/hooks/use-media-query';
import {
  buildCoverageLine,
  computeScreeningRate,
  countPeople,
  describePace,
  getCoverage,
  getGroupName,
  type CoveragePoint,
  type ElderlyTotal,
} from '../progress';

const CoverageLineChart = lazy(() =>
  import('./coverage-line-chart').then((m) => ({ default: m.CoverageLineChart })),
);

const LINE_KEY = 'inline-block w-6 border-t-2 border-kram';

function LineLegend({ isRunning, hasFinals }: { isRunning: boolean; hasFinals: boolean }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-kram-soft">
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="size-3 rounded-full bg-kram" />
        วันที่มีข้อมูลบันทึกไว้
      </li>
      {isRunning && (
        <>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className={`${LINE_KEY} border-dashed`} />
            {keepWords('อัตราเฉลี่ยตั้งแต่ต้นปีงบประมาณ และแนวโน้มหากคงอัตรานี้ไว้')}
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="h-4 w-[3px] rounded-full bg-[#d97706]" />
            วันนี้
          </li>
        </>
      )}
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className={`${LINE_KEY} border-dotted !border-kram-soft`} />
        {keepWords('คัดกรองเท่ากันทุกวันจนครบในวันสิ้นปีงบประมาณ')}
      </li>
      {hasFinals && (
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-3.5 rounded-full border-2 border-kram-ink bg-white"
          />
          {keepWords(isRunning ? 'ผลเมื่อสิ้นปีงบประมาณก่อน' : 'ผลเมื่อสิ้นปีงบประมาณ')}
        </li>
      )}
    </ul>
  );
}

/** The measured days in figures, for screen readers. */
function DayTable({ days }: { days: readonly CoveragePoint[] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>ความครอบคลุมของการคัดกรองในแต่ละวันที่มีข้อมูล</caption>
        <thead>
          <tr>
            <th scope="col">วันที่</th>
            <th scope="col">คัดกรองแล้ว</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.x}>
              <th scope="row">{day.dateLabel}</th>
              <td>{describeShare(day.measured ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Figures({
  total,
  year,
  hasChart,
}: {
  total: Pick<ElderlyTotal, 'screened' | 'waiting' | 'finals'>;
  year: FiscalYearProgress;
  hasChart: boolean;
}) {
  const { isRunning } = year;
  const rate = computeScreeningRate(total, year);
  const rates = rate && formatRates(rate);
  const items: Array<{ key: string; text: string; detail?: string }> = [
    {
      key: 'screened',
      text: `คัดกรอง${isRunning ? 'แล้ว' : 'ได้'} ${formatCount(total.screened)} คน จาก ${formatCount(countPeople(total))} คน`,
      detail: rates ? `เฉลี่ย${rates.period} ${rates.soFar} ตั้งแต่ต้นปีงบประมาณ` : undefined,
    },
    {
      key: 'waiting',
      text: `${getGroupName('waiting', isRunning)} ${formatCount(total.waiting)} คน`,
      detail:
        rates && total.waiting > 0
          ? `หากต้องการให้ครบภายในวันสิ้นปีงบประมาณ ต้องคัดกรอง${rates.period}ประมาณ ${rates.needed}`
          : undefined,
    },
    ...total.finals.map((final) => ({
      key: final.budgetYear,
      text: `ตลอดปีงบประมาณ ${final.budgetYear} คัดกรองได้${describeShare(getCoverage(final))}`,
      detail: `${formatCount(final.screened)} คน จาก ${formatCount(countPeople(final))} คน`,
    })),
  ];
  return (
    <>
      <h3 className="text-[17px] font-semibold">{hasChart ? 'ตัวเลขที่ใช้ในกราฟ' : 'ตัวเลขสรุป'}</h3>
      <ul className="divide-y divide-kram-rule text-[15px]">
        {items.map((item) => (
          <li key={item.key} className="py-2.5">
            {keepWords(item.text)}
            {item.detail && (
              <span className="block text-sm text-kram-soft">{keepWords(item.detail)}</span>
            )}
          </li>
        ))}
      </ul>
      {isRunning && (
        <p className="mt-1 text-sm text-kram-soft">
          {keepWords(
            `${hasChart ? 'เส้นประและ' : ''}อัตราต่อวันถือว่างานกระจายเท่ากันทุกวัน ใช้ดูจังหวะของงานเท่านั้น ไม่ใช่เป้าหมายที่ทางการกำหนด`,
          )}
        </p>
      )}
    </>
  );
}

/** Why there is no line, or what a line of few days means. */
function describeDays(
  trend: ElderlyTotal['trend'],
  days: readonly CoveragePoint[],
  isRunning: boolean,
): string {
  if (trend === null) {
    return 'ระบบบันทึกความคืบหน้ารายวันเป็นยอดรวมของหน่วยบริการ จึงแสดงกราฟไม่ได้เมื่อกรองตามตำบล';
  }
  const first = days[0]?.dateLabel;
  if (!first) {
    return isRunning
      ? 'ยังไม่มีข้อมูลรายวันของปีงบประมาณนี้ กราฟความคืบหน้าจะเริ่มแสดงหลังการซิงก์ครั้งถัดไป'
      : 'ไม่มีข้อมูลรายวันของปีงบประมาณนี้ จึงแสดงได้เฉพาะยอดเมื่อสิ้นปี';
  }
  return days.length === 1
    ? `${isRunning ? 'ระบบเริ่มบันทึกข้อมูลรายวันเมื่อ' : 'ระบบบันทึกข้อมูลไว้เฉพาะ'}วันที่ ${first} กราฟจึงมีข้อมูลจริงเพียง 1 วัน${isRunning ? ' และจะต่อเป็นเส้นเมื่อมีข้อมูลของวันถัดไป' : ''}`
    : `ระบบบันทึกข้อมูลไว้ ${formatCount(days.length)} วัน ตั้งแต่วันที่ ${first}`;
}

export function PaceSection({
  total,
  year,
  budgetYear,
  unitShares,
}: {
  total: ElderlyTotal;
  year: FiscalYearProgress;
  budgetYear: string;
  /** Share screened of each service unit on view. */
  unitShares: readonly number[];
}) {
  const isMobile = useIsMobile();
  const { isRunning } = year;
  const points = useMemo(
    () => buildCoverageLine(total, year, budgetYear),
    [total, year, budgetYear],
  );
  const days = points.filter((point) => point.measured !== undefined);
  const finals = useMemo(
    () =>
      // A past year has a result of its own
      [...(isRunning ? [] : [{ ...total, budgetYear }]), ...total.finals].map((final) => ({
        budgetYear: final.budgetYear,
        percent: getCoverage(final),
      })),
    [total, budgetYear, isRunning],
  );
  const height = isMobile ? 260 : 320;

  return (
    <section aria-labelledby="elderly-pace-heading">
      <h2 id="elderly-pace-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords(
          isRunning
            ? 'การคัดกรองคืบหน้าทันกับเวลาที่ผ่านไปหรือไม่'
            : `การคัดกรองทำได้เท่าใดเมื่อสิ้นปีงบประมาณ ${budgetYear}`,
        )}
      </h2>
      <p className="mt-1 max-w-[90ch]">
        {keepWords(describePace(total, year, budgetYear, unitShares))}
      </p>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white lg:grid lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <div className="min-w-0 px-3 py-4 sm:px-5">
          {days.length > 0 && (
            <>
              <LineLegend isRunning={isRunning} hasFinals={finals.length > 0} />
              <div className="mt-3">
                <LazyChart height={height}>
                  <div aria-hidden="true">
                    <CoverageLineChart
                      points={points}
                      finals={finals}
                      percent={getCoverage(total)}
                      year={year}
                      height={height}
                    />
                  </div>
                </LazyChart>
              </div>
              <DayTable days={days} />
            </>
          )}
          <p
            className={`max-w-[80ch] ${days.length > 0 ? 'mt-1 text-sm' : 'py-2 text-[15px]'} text-kram-soft`}
          >
            {keepWords(describeDays(total.trend, days, isRunning))}
          </p>
        </div>
        <div className="border-t border-kram-rule px-4 py-4 sm:px-6 lg:border-l lg:border-t-0">
          <Figures total={total} year={year} hasChart={days.length > 0} />
        </div>
      </div>
    </section>
  );
}
