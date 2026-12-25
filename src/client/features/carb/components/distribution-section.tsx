import { lazy, type ReactNode } from 'react';
import { formatCount, keepWords } from '@/features/overview/format';
import { CareNotice } from '@/features/report/care-notice';
import { describeShares } from '@/features/report/coverage';
import { CoverageBars } from '@/features/report/coverage-bars';
import { formatBin } from '@/features/report/head-count-bins';
import { LazyChart } from '@/features/report/lazy-chart';
import { useMediaQuery } from '@/hooks/use-media-query';
import {
  buildCoverage,
  buildYears,
  describeYears,
  HEAD_COUNT_CHART_HEIGHT,
  type YearOfCounts,
} from '../head-counts';
import { countStarted, type CarbTotal } from '../progress';
import { CARB_RAMP } from '../ramp';

const HeadCountChart = lazy(() =>
  import('./head-count-chart').then((m) => ({ default: m.HeadCountChart })),
);

/** The charts in figures, for screen readers. */
function HeadCountTable({ years }: { years: readonly YearOfCounts[] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>จำนวน อสม. จำแนกตามจำนวนประชาชนที่นับคาร์บให้</caption>
        <thead>
          <tr>
            <th scope="col">ประชาชนที่นับคาร์บให้</th>
            {years.map((year) => (
              <th key={year.budgetYear} scope="col">
                อสม. ในปีงบประมาณ {year.budgetYear}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(years[0]?.bins ?? []).map(({ citizens }, i) => (
            <tr key={citizens}>
              <th scope="row">{formatBin(citizens)}</th>
              {years.map((year) => (
                <td key={year.budgetYear}>{formatCount(year.bins[i]?.volunteers ?? 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Coverage({ total, isRunning }: { total: CarbTotal; isRunning: boolean }) {
  const coverage = buildCoverage(total);
  if (!coverage) {
    return countStarted(total) === 0 ? (
      <p className="py-2 text-[15px] text-kram-soft">
        {keepWords(`${isRunning ? 'ยัง' : ''}ไม่มี อสม. คนใดนับคาร์บให้ประชาชน`)}
      </p>
    ) : (
      <CareNotice problem="incomplete" />
    );
  }
  const { bands, shares, leftOut } = coverage;
  return (
    <>
      <p className="mb-3 mt-1 text-[15px]">
        {keepWords(describeShares(shares, 'นับคาร์บให้', isRunning))}
      </p>
      <CoverageBars bands={bands} caption="จำนวน อสม. จำแนกตามร้อยละที่นับคาร์บให้ของผู้ที่อยู่ในความดูแล" />
      <p className="mt-2 text-sm text-kram-soft">
        {keepWords(
          [
            `ผู้ที่อยู่ในความดูแลนับทุกวัยตามทะเบียน 3 หมอ${isRunning ? 'ล่าสุด' : 'ปัจจุบัน ไม่ใช่ของปีงบประมาณนั้น'}`,
            ...(leftOut > 0 ? [`ไม่รวม อสม. ${formatCount(leftOut)} คนที่ข้อมูลไม่พอให้เทียบ`] : []),
          ].join(' '),
        )}
      </p>
    </>
  );
}

/** How many citizens each อสม. counted for: as a head count, and as a share of those in care. */
export function DistributionSection({
  total,
  budgetYear,
  isRunning,
  careNotice,
}: {
  total: CarbTotal;
  budgetYear: string;
  isRunning: boolean;
  /** Stands in for the share when the registry has nobody for this area. */
  careNotice: ReactNode;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const years = buildYears(total, budgetYear);
  const drawn = years.filter((year) => year.counted > 0);
  const unstated = years.filter((year) => year.unstated > 0);

  return (
    <section aria-labelledby="carb-distribution-heading" tabIndex={-1} className="outline-none">
      <h2 id="carb-distribution-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords('อสม. แต่ละคนนับคาร์บให้ประชาชนได้กี่คน')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeYears(years, isRunning))}</p>

      <div
        className={`mt-4 rounded-xl border border-kram-rule bg-white ${drawn.length > 0 ? 'xl:grid xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]' : ''}`}
      >
        {drawn.length > 0 && (
          <div className="min-w-0 border-b border-kram-rule px-3 py-4 sm:px-5 xl:border-b-0 xl:border-r">
            <div className="space-y-4">
              {drawn.map((year) => (
                <div key={year.budgetYear}>
                  <h3 className="text-[17px] font-semibold">
                    {keepWords(
                      `ปีงบประมาณ ${year.budgetYear} มี อสม. ${formatCount(year.counted)} คนที่นับคาร์บให้ประชาชน`,
                    )}
                  </h3>
                  <p aria-hidden="true" className="mb-1 mt-1 text-sm text-kram-soft">
                    จำนวน อสม. (คน)
                  </p>
                  <LazyChart height={HEAD_COUNT_CHART_HEIGHT}>
                    <div aria-hidden="true">
                      <HeadCountChart
                        year={year}
                        color={
                          year.budgetYear === budgetYear
                            ? CARB_RAMP.citizensOnly
                            : CARB_RAMP.selfOnly
                        }
                        wide={wide}
                      />
                    </div>
                  </LazyChart>
                </div>
              ))}
            </div>
            <p aria-hidden="true" className="mt-1 text-center text-sm text-kram-soft">
              {keepWords('จำนวนประชาชนที่ อสม. แต่ละคนนับคาร์บให้ (คน)')}
            </p>
            <HeadCountTable years={drawn} />
            <p className="mt-3 text-sm text-kram-soft">
              {keepWords(
                [
                  `กราฟไม่รวม อสม. ที่${isRunning ? 'ยัง' : ''}ไม่ได้นับคาร์บให้ประชาชน`,
                  ...(drawn.length > 1
                    ? ['แกนตั้งของแต่ละปีใช้มาตราส่วนต่างกัน จึงไม่ควรเทียบความสูงของแท่งข้ามปี']
                    : []),
                  ...unstated.map(
                    (year) =>
                      `ปีงบประมาณ ${year.budgetYear} มี อสม. ${formatCount(year.unstated)} คนที่นับคาร์บให้ประชาชนแล้ว แต่ข้อมูลไม่ได้ระบุจำนวน จึงไม่อยู่ในกราฟ`,
                  ),
                ].join(' '),
              )}
            </p>
          </div>
        )}
        <div className="min-w-0 px-3 py-4 sm:px-5">
          <h3 className="text-[17px] font-semibold">
            {keepWords('นับได้ร้อยละเท่าใดของผู้ที่อยู่ในความดูแล')}
          </h3>
          {total.care ? <Coverage total={total} isRunning={isRunning} /> : careNotice}
        </div>
      </div>
    </section>
  );
}
