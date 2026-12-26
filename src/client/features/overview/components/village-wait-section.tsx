import { useId } from 'react';
import { UNKNOWN_VILLAGE_NAME } from '@/features/report/villages';
import type { DashboardOverviewUnitRow } from '@/types/api';
import { formatCount, keepWords, NO_DATA_LABEL } from '../format';
import { formatVillage, splitWaitVillages } from '../talking-points';
import { useUnitDetail } from '../use-unit-detail';
import { startWords } from '../volunteer-start';

/** ผู้รอคัดกรองรายหมู่บ้าน of the one service unit on view (ADR-0026). */
export function VillageWaitSection({
  row,
  budgetYear,
  tambons,
  isRunning,
  ready,
}: {
  row: DashboardOverviewUnitRow;
  budgetYear: string;
  tambons: string[];
  isRunning: boolean;
  /** `false` while the page still shows the previous area or year. */
  ready: boolean;
}) {
  const headingId = useId();
  const hasData = row.elderlyCoveragePercent !== null;
  const { containerRef, detail, failed, isFetching, retry } = useUnitDetail<HTMLElement>(
    budgetYear,
    row.unitCode,
    tambons,
    ready && hasData,
  );
  const { villages, withoutVillage, most } = splitWaitVillages(detail?.waitVillages ?? []);
  const withTambon = row.coveredTambons.length > 1;
  const isLoading = hasData && !failed && !detail;

  return (
    <section ref={containerRef} tabIndex={-1} aria-labelledby={headingId} className="outline-none">
      <h2 id={headingId} className="mb-3 text-[21px] font-semibold leading-snug lg:text-2xl">
        {keepWords(startWords(isRunning).perVillage)}
      </h2>
      <div className="rounded-xl border border-kram-rule bg-white px-4 py-5 text-[15px] sm:px-[22px]">
        {!hasData && <p className="text-kram-soft">{NO_DATA_LABEL}</p>}
        {failed && (
          <p role="alert">
            โหลดยอดรายหมู่บ้านไม่สำเร็จ{' '}
            <button
              type="button"
              aria-disabled={isFetching}
              onClick={() => void retry()}
              className="min-h-10 rounded-sm text-kram-fill underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
            >
              {isFetching ? 'กำลังโหลด…' : 'ลองใหม่'}
            </button>
          </p>
        )}
        {/* Stays in place, so that an empty result is announced */}
        <div role="status" className={isLoading ? 'h-40' : ''}>
          {isLoading && <span className="sr-only">กำลังโหลดยอดรายหมู่บ้าน…</span>}
          {detail?.waitVillages.length === 0 && (
            <p className="text-kram-soft">{keepWords('คัดกรองผู้สูงอายุครบทุกคนแล้ว')}</p>
          )}
        </div>
        {villages.length > 0 && (
          <ul aria-labelledby={headingId} className="space-y-2.5">
            {villages.map((village) => (
              <li
                key={`${village.tambon}|${village.villageNo}`}
                className="grid grid-cols-[1fr_auto] items-center gap-x-[18px] gap-y-1 lg:grid-cols-[236px_minmax(0,1fr)_72px]"
              >
                <span className="leading-snug">{formatVillage(village, withTambon)}</span>
                <span
                  aria-hidden="true"
                  className="col-span-2 row-start-2 block h-3 lg:col-span-1 lg:row-start-auto"
                >
                  <span
                    className="block h-full min-w-1 rounded-[3px] bg-kram-fill"
                    style={{ width: `${(village.count / most) * 100}%` }}
                  />
                </span>
                <span className="whitespace-nowrap text-right font-semibold">
                  {` ${formatCount(village.count)} คน`}
                </span>
              </li>
            ))}
          </ul>
        )}
        {withoutVillage > 0 && (
          <p className={villages.length > 0 ? 'mt-3.5' : ''}>
            {UNKNOWN_VILLAGE_NAME} <b className="font-semibold">{formatCount(withoutVillage)}</b> คน
          </p>
        )}
      </div>
    </section>
  );
}
