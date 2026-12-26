import type { ReactNode } from 'react';
import { formatDataDateTime, keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { REPORT_CONTENT } from './report-states';

/** Top of a report tab: the day of the fiscal year, a computed headline and the date of the data. */
export function ReportHeader({
  label,
  headline,
  year,
  budgetYear,
  updatedAt,
  children,
}: {
  label: string;
  /** One finding. */
  headline: string;
  year: FiscalYearProgress;
  budgetYear: string;
  updatedAt: string | null;
  /** The figures under the headline. */
  children?: ReactNode;
}) {
  const latest = formatDataDateTime(updatedAt);

  return (
    <section aria-label={label} className="bg-kram text-white">
      <div className={`${REPORT_CONTENT} pb-7 pt-5 lg:pt-8`}>
        <h2 className="text-[22px] font-semibold leading-normal lg:text-[30px]">
          <span className="mb-0.5 block text-base font-medium text-kram-pale lg:text-xl">
            {keepWords(
              year.isRunning
                ? `ปีงบประมาณ ${budgetYear} ผ่านไปแล้ว ${year.elapsedDays} จาก ${year.totalDays} วัน`
                : `ผลงานเมื่อสิ้นปีงบประมาณ ${budgetYear}`,
            )}{' '}
          </span>
          {keepWords(headline)}
        </h2>
        {latest && <p className="mt-1.5 text-[15px] text-kram-pale">ข้อมูลวันที่ {latest}</p>}

        {children}
      </div>
    </section>
  );
}
