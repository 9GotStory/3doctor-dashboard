import { lazy, type ComponentProps, type ReactNode } from 'react';
import { useMediaQuery } from '@/hooks/use-media-query';
import { formatCount, keepWords } from '@/features/overview/format';
import { LazyChart } from './lazy-chart';
import { ReportHeader } from './report-header';
import { stageChartHeight, type StageRow } from './stage-rows';

// Recharts is most of a report tab's JavaScript; the headline must not wait for it
const StageChart = lazy(() => import('./stage-chart').then((m) => ({ default: m.StageChart })));

/** The chart in figures, for screen readers. */
function StageTable({ rows, total }: { rows: readonly StageRow[]; total: number }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{`อสม. ${formatCount(total)} คน จำแนกตามขั้นของงาน`}</caption>
        <thead>
          <tr>
            <th scope="col">ขั้นของงาน</th>
            <th scope="col">จำนวน อสม. (คน)</th>
            <th scope="col">ร้อยละ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.name}</th>
              <td>{formatCount(row.count)}</td>
              <td>{((row.count / total) * 100).toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Top of a report tab about the work of each อสม.: the headline and one bar per stage. */
export function StageHeader({
  rows,
  total,
  lastYearNote,
  ...header
}: Omit<ComponentProps<typeof ReportHeader>, 'children'> & {
  rows: readonly StageRow[];
  /** Volunteers in all `rows`; with 0 only the headline shows. */
  total: number;
  lastYearNote: ReactNode;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  return (
    <ReportHeader {...header}>
      {total > 0 && (
        <>
          <div className="mt-5">
            <LazyChart height={stageChartHeight(rows.length, wide)}>
              <div aria-hidden="true">
                <StageChart rows={rows} total={total} wide={wide} />
              </div>
            </LazyChart>
          </div>
          <StageTable rows={rows} total={total} />
          <p className="mt-1 max-w-[95ch] text-sm text-kram-pale">
            {keepWords('แถบแสดงจำนวน อสม. ในขั้นนั้นเทียบกับ อสม. ทั้งหมด')}
          </p>
          {lastYearNote && <div className="mt-2 text-[15px]">{lastYearNote}</div>}
        </>
      )}
    </ReportHeader>
  );
}
