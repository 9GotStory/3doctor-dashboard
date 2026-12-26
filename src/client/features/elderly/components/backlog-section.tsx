import { lazy, useMemo } from 'react';
import { SCREENER_STATES } from '@shared/index';
import { formatCount, keepWords } from '@/features/overview/format';
import { formatBin } from '@/features/report/head-count-bins';
import { LazyChart } from '@/features/report/lazy-chart';
import { SegmentedBar } from '@/features/report/segmented-bar';
import { buildBacklogBins, sumVolunteers, TOP_BACKLOG_BIN, type BacklogBin } from '../backlog';
import { nameWaitingPeople, type ElderlyTotal } from '../progress';
import { getVolunteerSteps } from '../units';

const BacklogChart = lazy(() =>
  import('./backlog-chart').then((m) => ({ default: m.BacklogChart })),
);

const CHART_HEIGHT = 250;

/** The histogram in figures, for screen readers. */
function BacklogTable({ bins, caption }: { bins: readonly BacklogBin[]; caption: string }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <tbody>
          {bins.map(({ waiting, volunteers }) => (
            <tr key={waiting}>
              <th scope="row">{formatBin(waiting, TOP_BACKLOG_BIN)}</th>
              <td>อสม. {formatCount(volunteers)} คน</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** How much of the backlog is with the อสม. who have not started. */
export function BacklogSection({
  total: { volunteers, backlog },
  isRunning,
  onOpenVolunteers,
}: {
  total: Pick<ElderlyTotal, 'volunteers' | 'backlog'>;
  isRunning: boolean;
  /** Opens the work sheets of the อสม. who have not started. */
  onOpenVolunteers: () => void;
}) {
  const bins = useMemo(() => buildBacklogBins(backlog), [backlog]);
  const count = sumVolunteers(volunteers);
  if (count === 0) return null;

  const waits = nameWaitingPeople(isRunning);
  const steps = getVolunteerSteps(isRunning);
  const waiting = SCREENER_STATES.reduce((sum, state) => sum + volunteers[state].waiting, 0);
  return (
    <section aria-labelledby="elderly-backlog-heading">
      <h2 id="elderly-backlog-heading" className="text-xl font-semibold lg:text-2xl">
        {isRunning ? 'ความคืบหน้าของ อสม.' : 'ผลงานของ อสม.'}
      </h2>
      <div
        className={`mt-4 rounded-xl border border-kram-rule bg-white ${waiting > 0 ? 'lg:grid lg:grid-cols-2' : ''}`}
      >
        <div className="min-w-0 space-y-5 px-3 py-4 sm:px-5">
          <SegmentedBar
            title={`อสม. ${formatCount(count)} คน`}
            segments={steps.map((step) => ({
              label: step.short,
              count: volunteers[step.key].volunteers,
              color: step.color,
            }))}
          />
          {waiting > 0 && (
            <SegmentedBar
              title={`${waits} ${formatCount(waiting)} คน ตาม อสม. ผู้รับผิดชอบ`}
              segments={steps
                .filter((step) => step.key !== 'finished')
                .map((step) => ({
                  label: `อยู่กับ อสม. ที่${step.short}`,
                  count: volunteers[step.key].waiting,
                  color: step.color,
                }))}
            />
          )}
          {volunteers.notStarted.volunteers > 0 && (
            <button
              type="button"
              onClick={onOpenVolunteers}
              className="min-h-10 w-full rounded-lg border border-kram-control bg-white px-4 py-2 text-[15px] hover:border-kram-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill sm:w-auto"
            >
              {keepWords(`ดูใบงานของ อสม. ที่${isRunning ? 'ยังไม่เริ่ม' : 'ไม่ได้เริ่ม'}`)}
            </button>
          )}
        </div>
        {waiting > 0 && (
          <div className="min-w-0 border-t border-kram-rule px-3 py-4 sm:px-5 lg:border-l lg:border-t-0">
            <h3 className="mb-2 text-[17px] font-semibold">
              {keepWords(`จำนวน อสม. ตามจำนวน${waits}`)}
            </h3>
            <LazyChart height={CHART_HEIGHT}>
              <div aria-hidden="true">
                <BacklogChart bins={bins} height={CHART_HEIGHT} waits={waits} />
              </div>
            </LazyChart>
            <BacklogTable bins={bins} caption={`จำนวน อสม. จำแนกตามจำนวน${waits}`} />
          </div>
        )}
      </div>
    </section>
  );
}
