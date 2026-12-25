import { lazy, type ReactNode } from 'react';
import { NCDS_STAGES } from '@shared/index';
import { formatCount, keepWords } from '@/features/overview/format';
import { getStageText, type StageGroup } from '../progress';
import { STAGE_COLORS, STAGE_AXIS_HEIGHT } from '../units';
import { LazyChart } from '@/features/report/lazy-chart';
import type { StageBarsMode } from './stage-bars-chart';

const StageBarsChart = lazy(() =>
  import('./stage-bars-chart').then((m) => ({ default: m.StageBarsChart })),
);

export function StageLegend({ isRunning }: { isRunning: boolean }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-kram-soft">
      {NCDS_STAGES.map((stage, i) => (
        <li key={stage} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-3 rounded-sm"
            style={{ background: STAGE_COLORS[i] }}
          />
          {keepWords(getStageText(isRunning)[stage].short)}
        </li>
      ))}
    </ul>
  );
}

/** The chart in figures, for screen readers. */
function StageTable({
  groups,
  groupHeading,
  isRunning,
}: {
  groups: readonly StageGroup[];
  groupHeading: string;
  isRunning: boolean;
}) {
  return (
    <div className="sr-only">
      <table>
        <caption>จำนวน อสม. ในแต่ละขั้นของงาน จำแนกตาม{groupHeading} (คน)</caption>
        <thead>
          <tr>
            <th scope="col">{groupHeading}</th>
            {NCDS_STAGES.map((stage) => (
              <th key={stage} scope="col">
                {getStageText(isRunning)[stage].short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={group.code}>
              <th scope="row">{group.name}</th>
              {NCDS_STAGES.map((stage) => (
                <td key={stage}>{formatCount(group.stages[stage])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * How the อสม. of each group split across the stages: names on the left, one stacked bar each.
 * `renderName` may turn a name into a control as tall as its row.
 */
export function StageBars({
  groups,
  groupHeading,
  mode,
  rowHeight,
  isRunning,
  selected,
  onSelect,
  renderName,
}: {
  groups: readonly StageGroup[];
  groupHeading: string;
  mode: StageBarsMode;
  rowHeight: number;
  isRunning: boolean;
  selected?: string;
  onSelect?: (code: string) => void;
  renderName?: (group: StageGroup) => ReactNode;
}) {
  const selectedRow = groups.findIndex((group) => group.code === selected);
  return (
    <>
      <div className="grid grid-cols-[128px_minmax(0,1fr)] sm:grid-cols-[178px_minmax(0,1fr)]">
        <ul aria-hidden={renderName ? undefined : true}>
          {groups.map((group) => (
            <li key={group.code} style={{ height: rowHeight }}>
              {renderName?.(group) ?? (
                <span className="flex h-full items-center px-1.5 text-sm leading-tight sm:text-[15px]">
                  {group.name}
                </span>
              )}
            </li>
          ))}
        </ul>
        <div className="relative min-w-0">
          {selectedRow >= 0 && (
            <div
              aria-hidden="true"
              className="absolute inset-x-0 rounded-r-md bg-kram-wash"
              style={{ height: rowHeight, top: selectedRow * rowHeight }}
            />
          )}
          <div className="relative">
            <LazyChart height={groups.length * rowHeight + STAGE_AXIS_HEIGHT}>
              <div aria-hidden="true">
                <StageBarsChart
                  groups={groups}
                  mode={mode}
                  rowHeight={rowHeight}
                  isRunning={isRunning}
                  onSelect={onSelect}
                />
              </div>
            </LazyChart>
          </div>
        </div>
      </div>
      <StageTable groups={groups} groupHeading={groupHeading} isRunning={isRunning} />
    </>
  );
}
