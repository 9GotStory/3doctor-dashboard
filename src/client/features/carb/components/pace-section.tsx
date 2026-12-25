import type { ReactNode } from 'react';
import { keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { ItemPacePanel } from '@/features/report/item-pace-panel';
import {
  buildItemPace,
  computeCarbRates,
  describeCitizensRate,
  describeCitizensStatus,
  describeItemPace,
  isCountUnstated,
  type CarbTotal,
} from '../progress';
import { PopulationMeter } from './population-meter';
import { RateComparison } from './rate-comparison';

export function PaceSection({
  total,
  year,
  budgetYear,
  registryUpdatedAt,
  careNotice,
}: {
  total: CarbTotal;
  year: FiscalYearProgress;
  budgetYear: string;
  registryUpdatedAt: string | null;
  /** Stands in for the population when the registry has none for this area. */
  careNotice: ReactNode;
}) {
  const previousYear = String(Number(budgetYear) - 1);
  const items = buildItemPace(total);
  const rates = computeCarbRates(total, year);
  const hasRates = rates.citizens !== null || rates.volunteers !== null;
  const population = total.care?.population ?? 0;

  return (
    <section aria-labelledby="carb-pace-heading" tabIndex={-1} className="outline-none">
      <h2 id="carb-pace-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords(
          year.isRunning
            ? 'งานนับคาร์บคืบหน้าทันกับเวลาที่ผ่านไปหรือไม่'
            : `งานนับคาร์บทำได้เท่าใดเมื่อสิ้นปีงบประมาณ ${budgetYear}`,
        )}
      </h2>
      <p className="mt-1 max-w-[90ch]">
        {keepWords(
          [
            describeItemPace(items, year),
            ...(rates.citizens ? [describeCitizensRate(rates.citizens, previousYear)] : []),
          ].join(' '),
        )}
      </p>

      <div
        className={`mt-4 rounded-xl border border-kram-rule bg-white ${hasRates ? 'xl:grid xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]' : ''}`}
      >
        <div className="min-w-0 px-3 py-4 sm:px-5">
          <ItemPacePanel
            items={items}
            total={total.volunteers}
            year={year}
            budgetYear={budgetYear}
          />
          <h3 className="mt-6 text-[17px] font-semibold">เทียบกับประชากรในพื้นที่รับผิดชอบ</h3>
          {isCountUnstated(total) ? (
            <p className="py-2 text-[15px] text-kram-soft">
              ยังไม่มีตัวเลขประชาชนที่ได้รับการนับคาร์บ จึงยังเทียบกับประชากรไม่ได้
            </p>
          ) : population > 0 ? (
            <PopulationMeter
              counted={total.citizensCounted}
              countedLastYear={total.lastYear?.citizensCounted || null}
              population={population}
              previousYear={previousYear}
              registryUpdatedAt={registryUpdatedAt}
              isRunning={year.isRunning}
            />
          ) : (
            careNotice
          )}
          <p className="mt-4 max-w-[95ch] text-sm text-kram-soft">
            {keepWords(describeCitizensStatus(total, year.isRunning))}
          </p>
        </div>
        {hasRates && (
          <div className="border-t border-kram-rule px-4 py-4 sm:px-6 xl:border-l xl:border-t-0">
            <RateComparison
              rates={rates}
              remainingDays={year.totalDays - year.elapsedDays}
              previousYear={previousYear}
            />
          </div>
        )}
      </div>
    </section>
  );
}
