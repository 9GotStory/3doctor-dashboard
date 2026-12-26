import type { ReactNode } from 'react';
import type { FiscalYearProgress } from '@/features/overview/pace';
import type { ItemPace } from '@/features/report/item-pace';
import { ItemPacePanel } from '@/features/report/item-pace-panel';
import type { CareComparison } from '../care';
import { CareComparisons } from './care-comparisons';

export function PaceSection({
  items,
  total,
  year,
  budgetYear,
  comparisons,
  careNotice,
}: {
  /** `null` when ฐานข้อมูล อสม. has nothing to compare with. */
  comparisons: readonly CareComparison[] | null;
  /** Offers to load ฐานข้อมูล อสม. again; the only place on the page that does. */
  careNotice: ReactNode;
  items: readonly ItemPace[];
  total: number;
  year: FiscalYearProgress;
  budgetYear: string;
}) {
  const hasCare = comparisons !== null || Boolean(careNotice);
  return (
    <section aria-labelledby="ncds-pace-heading" tabIndex={-1} className="outline-none">
      <h2 id="ncds-pace-heading" className="text-xl font-semibold lg:text-2xl">
        {year.isRunning ? 'ความคืบหน้าของงาน' : 'ผลงานเมื่อสิ้นปี'}
      </h2>

      <div
        className={`mt-4 rounded-xl border border-kram-rule bg-white ${hasCare ? 'xl:grid xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]' : ''}`}
      >
        <div className="min-w-0 px-3 py-4 sm:px-5">
          <ItemPacePanel items={items} total={total} year={year} budgetYear={budgetYear} />
        </div>
        {hasCare && (
          <div className="border-t border-kram-rule px-4 py-4 sm:px-6 xl:border-l xl:border-t-0">
            <h3 className="text-[17px] font-semibold">เทียบกับผู้ที่อยู่ในความดูแลของ อสม.</h3>
            {comparisons ? <CareComparisons comparisons={comparisons} /> : careNotice}
          </div>
        )}
      </div>
    </section>
  );
}
