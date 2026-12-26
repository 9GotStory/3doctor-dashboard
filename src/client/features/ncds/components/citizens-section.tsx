import { lazy, useMemo } from 'react';
import { useMediaQuery } from '@/hooks/use-media-query';
import { formatCount, keepWords } from '@/features/overview/format';
import {
  buildCitizensBins,
  CITIZENS_CHART_HEIGHT,
  explainNoCounts,
  hasColumns,
  type CitizenCounts,
  type CitizensBin,
} from '../citizens';
import { buildCoverageBands, type CareByRecord } from '../care';
import type { NcdsRecord } from '../types';
import { CoverageBars } from '@/features/report/coverage-bars';
import { formatBin } from '@/features/report/head-count-bins';
import { LazyChart } from '@/features/report/lazy-chart';

const CitizensChart = lazy(() =>
  import('./citizens-chart').then((m) => ({ default: m.CitizensChart })),
);

/** The chart in figures, for screen readers. */
function CitizensTable({ bins, budgetYear }: { bins: CitizensBin[]; budgetYear: string }) {
  const hasPrevious = bins.some((bin) => bin.previous !== null);
  return (
    <div className="sr-only">
      <table>
        <caption>จำนวน อสม. จำแนกตามจำนวนประชาชนที่คัดกรองได้</caption>
        <thead>
          <tr>
            <th scope="col">ประชาชนที่คัดกรองได้</th>
            <th scope="col">อสม. ในปีงบประมาณ {budgetYear}</th>
            {hasPrevious && <th scope="col">อสม. ในปีงบประมาณ {Number(budgetYear) - 1}</th>}
          </tr>
        </thead>
        <tbody>
          {bins.map((bin) => (
            <tr key={bin.citizens}>
              <th scope="row">{formatBin(bin.citizens)}</th>
              <td>{formatCount(bin.volunteers)}</td>
              {bin.previous !== null && <td>{formatCount(bin.previous)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CitizensSection({
  now,
  last,
  budgetYear,
  isRunning,
  records,
  careOf,
}: {
  records: readonly NcdsRecord[];
  careOf: CareByRecord | null;
  now: CitizenCounts;
  last: CitizenCounts | null;
  budgetYear: string;
  isRunning: boolean;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const bins = useMemo(() => buildCitizensBins(now, last), [now, last]);
  const hasPrevious = bins.some((bin) => bin.previous !== null);
  const noCounts = explainNoCounts(now, isRunning);
  const coverage = useMemo(
    () => careOf && buildCoverageBands(records, careOf, isRunning),
    [records, careOf, isRunning],
  );

  return (
    <section aria-labelledby="ncds-citizens-heading" tabIndex={-1} className="outline-none">
      <h2 id="ncds-citizens-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords('จำนวนประชาชนที่ อสม. แต่ละคนคัดกรอง')}
      </h2>
      {noCounts && <p className="mt-1">{keepWords(noCounts)}</p>}
      {hasColumns(bins) && (
        <div
          className={`mt-4 rounded-xl border border-kram-rule bg-white ${coverage ? 'xl:grid xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]' : ''}`}
        >
          <div className="min-w-0 px-3 py-4 sm:px-5">
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-kram-soft">
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="size-3 rounded-sm bg-kram-fill" />
                ปีงบประมาณ {budgetYear}
              </li>
              {hasPrevious && (
                <li className="flex items-center gap-2">
                  <span aria-hidden="true" className="h-0.5 w-5 bg-kram-ink" />
                  ปีงบประมาณ {Number(budgetYear) - 1}
                </li>
              )}
            </ul>
            <p aria-hidden="true" className="mb-1 mt-3 text-sm text-kram-soft">
              จำนวน อสม. (คน)
            </p>
            <LazyChart height={CITIZENS_CHART_HEIGHT}>
              <div aria-hidden="true">
                <CitizensChart bins={bins} budgetYear={budgetYear} wide={wide} />
              </div>
            </LazyChart>
            <CitizensTable bins={bins} budgetYear={budgetYear} />
          </div>
          {coverage && (
            <div className="min-w-0 border-t border-kram-rule px-3 py-4 sm:px-5 xl:border-l xl:border-t-0">
              <h3 className="mb-3 text-[17px] font-semibold">
                {keepWords('สัดส่วนที่คัดกรองแล้วของผู้ที่อยู่ในความดูแล')}
              </h3>
              <CoverageBars
                bands={coverage.bands}
                caption="จำนวน อสม. จำแนกตามสัดส่วนที่คัดกรองได้ของผู้ที่มีอายุ 35 ปีขึ้นไปในความดูแล"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
