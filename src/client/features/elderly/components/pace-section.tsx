import { lazy, useMemo } from 'react';
import { formatCount, formatShare, keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { formatRates } from '@/features/report/daily-rate';
import { LazyChart } from '@/features/report/lazy-chart';
import { useIsMobile } from '@/hooks/use-media-query';
import {
  buildCoverageLine,
  computeScreeningRate,
  countPeople,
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
        วันที่มีข้อมูล
      </li>
      {isRunning && (
        <>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className={`${LINE_KEY} border-dashed`} />
            {keepWords('แนวโน้มตามอัตราเฉลี่ย')}
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="h-4 w-[3px] rounded-full bg-[#d97706]" />
            วันนี้
          </li>
        </>
      )}
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className={`${LINE_KEY} border-dotted !border-kram-soft`} />
        {keepWords('คัดกรองเท่ากันทุกวันจนครบ')}
      </li>
      {hasFinals && (
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-3.5 rounded-full border-2 border-kram-ink bg-white"
          />
          {keepWords(isRunning ? 'สิ้นปีงบประมาณก่อน' : 'สิ้นปีงบประมาณ')}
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
              <td>{formatShare(day.measured ?? 0)}</td>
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
}: {
  total: Pick<ElderlyTotal, 'screened' | 'waiting' | 'finals'>;
  year: FiscalYearProgress;
}) {
  const { isRunning } = year;
  const rate = computeScreeningRate(total, year);
  const rates = rate && formatRates(rate);
  const items: Array<{ key: string; text: string; detail?: string }> = [
    {
      key: 'screened',
      text: `คัดกรอง${isRunning ? 'แล้ว' : 'ได้'} ${formatCount(total.screened)} จาก ${formatCount(countPeople(total))} คน`,
      detail: rates ? `เฉลี่ย${rates.period} ${rates.soFar}` : undefined,
    },
    {
      key: 'waiting',
      text: `${getGroupName('waiting', isRunning)} ${formatCount(total.waiting)} คน`,
      detail:
        rates && total.waiting > 0
          ? `หากจะให้ครบภายในสิ้นปีงบประมาณ ต้องคัดกรอง${rates.period}ประมาณ ${rates.needed}`
          : undefined,
    },
    ...total.finals.map((final) => ({
      key: final.budgetYear,
      text: `ปีงบประมาณ ${final.budgetYear} คัดกรองได้ ${formatShare(getCoverage(final))}`,
      detail: `${formatCount(final.screened)} จาก ${formatCount(countPeople(final))} คน`,
    })),
  ];
  return (
    <>
      <h3 className="text-[17px] font-semibold">ตัวเลขสรุป</h3>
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
    </>
  );
}

export function PaceSection({
  total,
  year,
  budgetYear,
}: {
  total: ElderlyTotal;
  year: FiscalYearProgress;
  budgetYear: string;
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
        {isRunning ? 'ความคืบหน้าของการคัดกรอง' : 'ผลงานเมื่อสิ้นปี'}
      </h2>
      <div
        className={`mt-4 rounded-xl border border-kram-rule bg-white ${days.length > 0 ? 'lg:grid lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]' : ''}`}
      >
        {days.length > 0 && (
          <div className="min-w-0 border-b border-kram-rule px-3 py-4 sm:px-5 lg:border-b-0 lg:border-r">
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
          </div>
        )}
        <div className="px-4 py-4 sm:px-6">
          <Figures total={total} year={year} />
        </div>
      </div>
    </section>
  );
}
