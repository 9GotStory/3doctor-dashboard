import { lazy, type ReactNode } from 'react';
import { formatCount, keepWords } from '@/features/overview/format';
import { LazyChart } from './lazy-chart';
import { NamedRows } from './named-rows';
import {
  STAGE_AXIS_HEIGHT,
  type StageBarsMode,
  type StageGroup,
  type StageStep,
} from './stage-groups';

const StageBarsChart = lazy(() =>
  import('./stage-bars-chart').then((m) => ({ default: m.StageBarsChart })),
);

export function StageLegend({ steps }: { steps: readonly StageStep[] }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-kram-soft">
      {steps.map((step) => (
        <li key={step.key} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-3 rounded-sm"
            style={{ background: step.color }}
          />
          {keepWords(step.short)}
        </li>
      ))}
    </ul>
  );
}

/** The chart in figures, for screen readers. */
function StageTable({
  groups,
  caption,
  groupHeading,
  steps,
}: {
  groups: readonly StageGroup[];
  caption: string;
  groupHeading: string;
  steps: readonly StageStep[];
}) {
  const hasNotes = groups.some((group) => group.note);
  return (
    <div className="sr-only">
      <table>
        <caption>
          {caption} จำแนกตาม{groupHeading} (คน)
        </caption>
        <thead>
          <tr>
            <th scope="col">{groupHeading}</th>
            {steps.map((step) => (
              <th key={step.key} scope="col">
                {step.short}
              </th>
            ))}
            {hasNotes && <th scope="col">หมายเหตุ</th>}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={group.code}>
              <th scope="row">{group.name}</th>
              {steps.map((step) => (
                <td key={step.key}>{formatCount(group.stages[step.key] ?? 0)}</td>
              ))}
              {hasNotes && <td>{group.note}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** How the people of each group split across the stages: one stacked bar each. */
export function StageBars({
  groups,
  people = 'อสม.',
  caption = 'จำนวน อสม. ในแต่ละขั้นของงาน',
  groupHeading,
  steps,
  mode,
  rowHeight,
  selected,
  onSelect,
  renderName,
  wideNames,
}: {
  groups: readonly StageGroup[];
  /** Whom a bar counts. */
  people?: string;
  /** Of the text alternative. */
  caption?: string;
  groupHeading: string;
  steps: readonly StageStep[];
  mode: StageBarsMode;
  rowHeight: number;
  /** Codes of the groups to mark. */
  selected?: readonly string[];
  onSelect?: (code: string) => void;
  renderName?: (group: StageGroup) => ReactNode;
  wideNames?: boolean;
}) {
  return (
    <>
      <NamedRows
        rows={groups}
        rowHeight={rowHeight}
        selected={selected}
        renderName={renderName}
        wideNames={wideNames}
      >
        <LazyChart height={groups.length * rowHeight + STAGE_AXIS_HEIGHT}>
          <div aria-hidden="true">
            <StageBarsChart
              groups={groups}
              people={people}
              steps={steps}
              mode={mode}
              rowHeight={rowHeight}
              onSelect={onSelect}
            />
          </div>
        </LazyChart>
      </NamedRows>
      <StageTable groups={groups} caption={caption} groupHeading={groupHeading} steps={steps} />
    </>
  );
}
