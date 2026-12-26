import { lazy } from 'react';
import { formatCount, keepWords } from '@/features/overview/format';
import { CoverageBars } from '@/features/report/coverage-bars';
import { formatBin } from '@/features/report/head-count-bins';
import { LazyChart } from '@/features/report/lazy-chart';
import { useMediaQuery } from '@/hooks/use-media-query';
import {
  buildCoverage,
  buildYears,
  explainNoCounts,
  HEAD_COUNT_CHART_HEIGHT,
  type YearOfCounts,
} from '../head-counts';
import type { CarbTotal } from '../progress';

const THIS_YEAR = '#2b3f86';
const LAST_YEAR = '#6c80c9';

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

/** How many citizens each อสม. counted for: as a head count, and as a share of those in care. */
export function DistributionSection({
  total,
  budgetYear,
  isRunning,
}: {
  total: CarbTotal;
  budgetYear: string;
  isRunning: boolean;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const years = buildYears(total, budgetYear);
  const [current] = years;
  const drawn = years.filter((year) => year.counted > 0);
  const coverage = buildCoverage(total);

  return (
    <section aria-labelledby="carb-distribution-heading" tabIndex={-1} className="outline-none">
      <h2 id="carb-distribution-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords('จำนวนประชาชนที่ อสม. แต่ละคนนับให้')}
      </h2>
      {current?.counted === 0 && (
        <p className="mt-1">{keepWords(explainNoCounts(current, isRunning))}</p>
      )}

      {drawn.length > 0 && (
        <div
          className={`mt-4 rounded-xl border border-kram-rule bg-white ${coverage ? 'xl:grid xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]' : ''}`}
        >
          <div className="min-w-0 px-3 py-4 sm:px-5">
            <div className="space-y-4">
              {drawn.map((year) => (
                <div key={year.budgetYear}>
                  <h3 className="text-[17px] font-semibold">
                    {keepWords(
                      `ปีงบประมาณ ${year.budgetYear} (อสม. ${formatCount(year.counted)} คน)`,
                    )}
                  </h3>
                  <p aria-hidden="true" className="mb-1 mt-1 text-sm text-kram-soft">
                    จำนวน อสม. (คน)
                  </p>
                  <LazyChart height={HEAD_COUNT_CHART_HEIGHT}>
                    <div aria-hidden="true">
                      <HeadCountChart
                        year={year}
                        color={year.budgetYear === budgetYear ? THIS_YEAR : LAST_YEAR}
                        wide={wide}
                      />
                    </div>
                  </LazyChart>
                </div>
              ))}
            </div>
            <p aria-hidden="true" className="mt-1 text-center text-sm text-kram-soft">
              จำนวนประชาชน (คน)
            </p>
            <HeadCountTable years={drawn} />
          </div>
          {coverage && (
            <div className="min-w-0 border-t border-kram-rule px-3 py-4 sm:px-5 xl:border-l xl:border-t-0">
              <h3 className="mb-3 text-[17px] font-semibold">
                {keepWords('สัดส่วนที่นับแล้วของผู้ที่อยู่ในความดูแล')}
              </h3>
              <CoverageBars
                bands={coverage.bands}
                caption="จำนวน อสม. จำแนกตามสัดส่วนที่นับคาร์บให้ของผู้ที่อยู่ในความดูแล"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
