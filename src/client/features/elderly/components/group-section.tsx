import { lazy, useMemo } from 'react';
import type { ElderlySummaryResponse } from '@/types/api';
import { describeShare, formatCount, keepWords } from '@/features/overview/format';
import { CareNotice } from '@/features/report/care-notice';
import { LazyChart } from '@/features/report/lazy-chart';
import { STAGE_AXIS_HEIGHT } from '@/features/report/stage-groups';
import {
  buildCoveragePanels,
  describeCoverageGaps,
  describePanel,
  MIN_GROUP,
  type CoveragePanel,
} from '../group-coverage';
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
              <td>{group.percent === null ? 'น้อยเกินกว่าจะเทียบ' : describeShare(group.percent)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Panel({
  panel,
  overall,
  registryStatus,
  onRetry,
  isRetrying,
}: {
  panel: CoveragePanel;
  overall: number;
  registryStatus: ElderlySummaryResponse['registryStatus'];
  /** Loads the page again, for a registry that could not be read. */
  onRetry: () => unknown;
  isRetrying: boolean;
}) {
  const { groups, isMissing, note, by, key } = panel;
  return (
    <div className="min-w-0">
      <h3 className="text-[17px] font-semibold">จำแนกตาม{by}</h3>
      {isMissing ? (
        key === 'lastYear' ? (
          <p className="py-2 text-[15px] text-kram-soft">ยังไม่มีข้อมูลของปีก่อน จึงยังแสดงส่วนนี้ไม่ได้</p>
        ) : (
          <CareNotice
            problem={registryStatus === 'failed' ? 'failed' : 'empty'}
            {...(registryStatus === 'failed' && { onRetry, isRetrying })}
          />
        )
      ) : (
        <>
          <p className="mb-2 mt-1 text-[15px]">{keepWords(describePanel(panel))}</p>
          {groups.length > 0 && (
            <>
              <LazyChart height={groups.length * ROW_HEIGHT + STAGE_AXIS_HEIGHT}>
                <div aria-hidden="true">
                  <GroupCoverageChart groups={groups} overall={overall} rowHeight={ROW_HEIGHT} />
                </div>
              </LazyChart>
              <PanelTable panel={panel} />
            </>
          )}
          {note && <p className="mt-1 text-sm text-kram-soft">{keepWords(note)}</p>}
        </>
      )}
    </div>
  );
}

/** Coverage by age, dependency group, sex and last year's result, on one scale. */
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
  const panels = useMemo(() => buildCoveragePanels(total), [total]);
  const overall = getCoverage(total);
  const hasSmallGroup = panels.some((panel) => panel.groups.some((g) => g.percent === null));
  return (
    <section aria-labelledby="elderly-groups-heading" tabIndex={-1} className="outline-none">
      <h2 id="elderly-groups-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords('มีผู้สูงอายุกลุ่มใดที่ได้รับการคัดกรองน้อยกว่ากลุ่มอื่นหรือไม่')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeCoverageGaps(panels, overall))}</p>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3 py-4 sm:px-5">
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-kram-soft">
          <li className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-3 flex-none rounded-sm"
              style={{ background: SCREENED_COLOR }}
            />
            {keepWords('คัดกรองแล้ว คิดเป็นร้อยละของผู้สูงอายุในกลุ่มนั้น')}
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-4 w-0.5 flex-none bg-kram-ink" />
            {keepWords(`ผู้สูงอายุทั้งหมดในพื้นที่ที่เลือก ${describeShare(overall)}`)}
          </li>
        </ul>
        {/* Two columns of their own, because the panels differ in height */}
        <div className="mt-5 grid gap-x-10 gap-y-8 md:grid-cols-2">
          {[panels.slice(0, 2), panels.slice(2)].map((column) => (
            <div key={column[0]?.key} className="min-w-0 space-y-8">
              {column.map((panel) => (
                <Panel
                  key={panel.key}
                  panel={panel}
                  overall={overall}
                  registryStatus={registryStatus}
                  onRetry={onRetry}
                  isRetrying={isRetrying}
                />
              ))}
            </div>
          ))}
        </div>
        {hasSmallGroup && (
          <p className="mt-6 text-sm text-kram-soft">
            {keepWords(
              `กลุ่มที่มีไม่ถึง ${MIN_GROUP} คนแสดงเฉพาะจำนวน เพราะผู้สูงอายุเพียงคนเดียวทำให้ร้อยละเปลี่ยนไปมาก`,
            )}
          </p>
        )}
      </div>
    </section>
  );
}
