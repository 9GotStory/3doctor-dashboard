import { lazy, useMemo } from 'react';
import { useMediaQuery } from '@/hooks/use-media-query';
import { formatCount, keepWords } from '@/features/overview/format';
import {
  buildCitizensBins,
  CITIZENS_CHART_HEIGHT,
  describeCitizens,
  formatBin,
  type CitizenCounts,
  type CitizensBin,
} from '../citizens';
import { LazyChart } from './lazy-chart';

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
}: {
  now: CitizenCounts;
  last: CitizenCounts | null;
  budgetYear: string;
  isRunning: boolean;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const bins = useMemo(() => buildCitizensBins(now, last), [now, last]);
  const hasPrevious = bins.some((bin) => bin.previous !== null);
  const unstated = [
    { year: budgetYear, count: now.unstated },
    { year: String(Number(budgetYear) - 1), count: last?.unstated ?? 0 },
  ].filter(({ count }) => count > 0);
  const hasColumns = bins.some((bin) => bin.volunteers > 0 || (bin.previous ?? 0) > 0);

  return (
    <section aria-labelledby="ncds-citizens-heading">
      <h2 id="ncds-citizens-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords('อสม. แต่ละคนคัดกรองประชาชนได้กี่คน')}
      </h2>
      <p className="mt-1 max-w-[90ch]">
        {keepWords(describeCitizens(now, last, { budgetYear, isRunning }))}
      </p>
      {unstated.map(({ year, count }) => (
        <p key={year} className="text-[15px] text-kram-soft">
          {keepWords(
            `ปีงบประมาณ ${year} มี อสม. ${formatCount(count)} คนที่คัดกรองประชาชนแล้ว แต่ข้อมูลไม่ได้ระบุจำนวน จึงไม่อยู่ในกราฟ`,
          )}
        </p>
      ))}
      {hasColumns && (
        <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3 py-4 sm:px-5">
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
            <li>{keepWords(`กราฟนี้ไม่รวม อสม. ที่${isRunning ? 'ยัง' : ''}ไม่ได้คัดกรองประชาชน`)}</li>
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
      )}
    </section>
  );
}
