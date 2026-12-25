import { lazy, type ReactNode } from 'react';
import { useMediaQuery } from '@/hooks/use-media-query';
import { formatCount, formatDataDateTime, keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { LazyChart } from './lazy-chart';
import { REPORT_CONTENT } from './report-states';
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

/** Top of a report tab: the day of the fiscal year, a computed headline and one bar per stage. */
export function StageHeader({
  label,
  lead,
  headline,
  rows,
  total,
  unitCount,
  year,
  budgetYear,
  updatedAt,
  lastYearNote,
}: {
  label: string;
  /** What the items of this report are. */
  lead: string;
  /** Parts that may each start a new line. */
  headline: readonly string[];
  rows: readonly StageRow[];
  /** Volunteers in all `rows`; with 0 only the headline shows. */
  total: number;
  unitCount: number;
  year: FiscalYearProgress;
  budgetYear: string;
  updatedAt: string | null;
  lastYearNote: ReactNode;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const latest = formatDataDateTime(updatedAt);
  const facts = [
    ...(latest ? [`ข้อมูลล่าสุดเมื่อวันที่ ${latest}`] : []),
    ...(unitCount > 0 ? [`จากหน่วยบริการ ${formatCount(unitCount)} แห่ง`] : []),
  ];

  return (
    <section aria-label={label} className="bg-kram text-white">
      <div className={`${REPORT_CONTENT} pb-7 pt-5 lg:pt-8`}>
        <h2 className="text-[22px] font-semibold leading-normal lg:text-[30px]">
          <span className="mb-0.5 block text-base font-medium text-kram-pale lg:text-xl">
            {keepWords(
              `${
                year.isRunning
                  ? `ปีงบประมาณ ${budgetYear} ผ่านไปแล้ว ${year.elapsedDays} จาก ${year.totalDays} วัน`
                  : `ผลงานเมื่อสิ้นปีงบประมาณ ${budgetYear}`
              } ${lead}`,
            )}{' '}
          </span>
          {headline.map((part) => (
            <span key={part} className="inline-block">
              {keepWords(part)}
              {part.endsWith(' ') && '\u00a0'}
            </span>
          ))}
        </h2>
        {facts.length > 0 && <p className="mt-1.5 text-[15px] text-kram-pale">{facts.join(' ')}</p>}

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
      </div>
    </section>
  );
}
