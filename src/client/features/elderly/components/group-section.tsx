import { lazy, useMemo } from 'react';
import type { ElderlySummaryResponse } from '@/types/api';
import { formatCount, formatShare, keepWords } from '@/features/overview/format';
import { CareNotice } from '@/features/report/care-notice';
import { LazyChart } from '@/features/report/lazy-chart';
import { STAGE_AXIS_HEIGHT } from '@/features/report/stage-groups';
import { buildCoveragePanels, type CoveragePanel } from '../group-coverage';
import { getCoverage, type ElderlyTotal } from '../progress';
import { SCREENED_COLOR } from '../units';

const GroupCoverageChart = lazy(() =>
  import('./group-coverage-chart').then((m) => ({ default: m.GroupCoverageChart })),
);

const ROW_HEIGHT = 34;

/** The chart in figures, for screen readers. */
function PanelTable({ panel }: { panel: CoveragePanel }) {
  return (
    <div className="sr-only">
      <table>
        <caption>สัดส่วนผู้สูงอายุที่คัดกรองแล้ว จำแนกตาม{panel.by}</caption>
        <thead>
          <tr>
            <th scope="col">กลุ่ม</th>
            <th scope="col">คัดกรองแล้ว (คน)</th>
            <th scope="col">ทั้งหมด (คน)</th>
            <th scope="col">สัดส่วน</th>
          </tr>
        </thead>
        <tbody>
          {panel.groups.map((group) => (
            <tr key={group.name}>
              <th scope="row">{group.name}</th>
              <td>{formatCount(group.screened)}</td>
              <td>{formatCount(group.screened + group.waiting)}</td>
              <td>{group.percent === null ? 'น้อยเกินกว่าจะเทียบ' : formatShare(group.percent)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Coverage by age, sex, dependency group and last year's result, on one scale. */
export function GroupSection({
  total,
  registryStatus,
  onRetry,
  isRetrying,
}: {
  total: ElderlyTotal;
  registryStatus: ElderlySummaryResponse['registryStatus'];
  /** Loads the page again, for a registry that could not be read. */
  onRetry: () => unknown;
  isRetrying: boolean;
}) {
  const panels = useMemo(
    () => buildCoveragePanels(total).filter((panel) => panel.groups.length > 0),
    [total],
  );
  const overall = getCoverage(total);
  const half = Math.ceil(panels.length / 2);
  return (
    <section aria-labelledby="elderly-groups-heading" tabIndex={-1} className="outline-none">
      <h2 id="elderly-groups-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords('สัดส่วนที่คัดกรองแล้วรายกลุ่ม')}
      </h2>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3 py-4 sm:px-5">
        {panels.length > 0 && (
          <>
            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-kram-soft">
              <li className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-3 flex-none rounded-sm"
                  style={{ background: SCREENED_COLOR }}
                />
                {keepWords('คัดกรองแล้ว')}
              </li>
              <li className="flex items-center gap-1.5">
                <span aria-hidden="true" className="h-4 w-0.5 flex-none bg-kram-ink" />
                {keepWords(`ผู้สูงอายุทั้งหมด ${formatShare(overall)}`)}
              </li>
            </ul>
            {/* Two columns of their own, because the panels differ in height */}
            <div className="mt-5 grid gap-x-10 gap-y-8 md:grid-cols-2">
              {[panels.slice(0, half), panels.slice(half)].map((column) => (
                <div key={column[0]?.key ?? 'none'} className="min-w-0 space-y-8">
                  {column.map((panel) => (
                    <div key={panel.key} className="min-w-0">
                      <h3 className="mb-2 text-[17px] font-semibold">{panel.by}</h3>
                      <LazyChart height={panel.groups.length * ROW_HEIGHT + STAGE_AXIS_HEIGHT}>
                        <div aria-hidden="true">
                          <GroupCoverageChart
                            groups={panel.groups}
                            overall={overall}
                            rowHeight={ROW_HEIGHT}
                          />
                        </div>
                      </LazyChart>
                      <PanelTable panel={panel} />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </>
        )}
        {registryStatus === 'failed' ? (
          <CareNotice problem="failed" onRetry={onRetry} isRetrying={isRetrying} />
        ) : (
          panels.length === 0 && (
            <p className="py-2 text-[15px] text-kram-soft">ไม่มีข้อมูลสำหรับแบ่งกลุ่มผู้สูงอายุ</p>
          )
        )}
      </div>
    </section>
  );
}
