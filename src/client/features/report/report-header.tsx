import { Fragment, type ReactNode } from 'react';
import { formatCount, formatDataDateTime, keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { REPORT_CONTENT } from './report-states';

/** Top of a report tab: the day of the fiscal year, a computed headline and the date of the data. */
export function ReportHeader({
  label,
  lead,
  headline,
  unitCount,
  year,
  budgetYear,
  updatedAt,
  children,
}: {
  label: string;
  /** What the work of this report is. */
  lead: string;
  /** Parts that may each start a new line. */
  headline: readonly string[];
  unitCount: number;
  year: FiscalYearProgress;
  budgetYear: string;
  updatedAt: string | null;
  /** The figures under the headline. */
  children?: ReactNode;
}) {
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
            <Fragment key={part}>
              <span className="inline-block">{keepWords(part.trimEnd())}</span>
              {part.endsWith(' ') && ' '}
            </Fragment>
          ))}
        </h2>
        {facts.length > 0 && <p className="mt-1.5 text-[15px] text-kram-pale">{facts.join(' ')}</p>}

        {children}
      </div>
    </section>
  );
}
