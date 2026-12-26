import type { ReactNode } from 'react';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { ItemPacePanel } from '@/features/report/item-pace-panel';
import { buildItemPace, computeCarbRates, isCountUnstated, type CarbTotal } from '../progress';
import { PopulationMeter } from './population-meter';
import { RateComparison } from './rate-comparison';

export function PaceSection({
  total,
  year,
  budgetYear,
  careNotice,
}: {
  total: CarbTotal;
  year: FiscalYearProgress;
  budgetYear: string;
  /** Stands in for the population when the registry has none for this area. */
  careNotice: ReactNode;
}) {
  const previousYear = String(Number(budgetYear) - 1);
  const rates = computeCarbRates(total, year);
  const hasRates = rates.citizens !== null || rates.volunteers !== null;
  const population = total.care?.population || null;

  return (
    <section aria-labelledby="carb-pace-heading" tabIndex={-1} className="outline-none">
      <h2 id="carb-pace-heading" className="text-xl font-semibold lg:text-2xl">
        {year.isRunning ? 'ความคืบหน้าของงาน' : 'ผลงานเมื่อสิ้นปี'}
      </h2>

      <div
        className={`mt-4 rounded-xl border border-kram-rule bg-white ${hasRates ? 'xl:grid xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]' : ''}`}
      >
        <div className="min-w-0 px-3 py-4 sm:px-5">
          <ItemPacePanel
            items={buildItemPace(total)}
            total={total.volunteers}
            year={year}
            budgetYear={budgetYear}
          />
          <h3 className="mt-6 text-[17px] font-semibold">ประชาชนที่ได้รับการนับคาร์บ</h3>
          {isCountUnstated(total) ? (
            <p className="py-2 text-[15px] text-kram-soft">ข้อมูลไม่ได้ระบุจำนวนประชาชน</p>
          ) : (
            <PopulationMeter
              counted={total.citizensCounted}
              countedLastYear={total.lastYear?.citizensCounted || null}
              population={population}
              year={nameYear(year.isRunning, budgetYear)}
              previousYear={nameYear(false, previousYear)}
            />
          )}
          {population === null && careNotice}
        </div>
        {hasRates && (
          <div className="border-t border-kram-rule px-4 py-4 sm:px-6 xl:border-l xl:border-t-0">
            <RateComparison rates={rates} />
          </div>
        )}
      </div>
    </section>
  );
}

const nameYear = (isRunning: boolean, budgetYear: string) =>
  isRunning ? 'ปีนี้' : `ปีงบประมาณ ${budgetYear}`;
