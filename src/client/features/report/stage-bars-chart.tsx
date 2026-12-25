import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import {
  STAGE_AXIS_HEIGHT,
  type StageBarsMode,
  type StageGroup,
  type StageStep,
} from './stage-groups';

const INK = '#161f3d';
const SOFT = '#525d7a';
const NOTE_WIDTH = 86;

function GroupTooltip({
  active,
  payload,
  people,
  steps,
}: {
  people: string;
  steps: readonly StageStep[];
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: StageGroup }>;
}) {
  const group = payload?.[0]?.payload;
  if (!active || !group) return null;
  return (
    <div className="max-w-[320px] rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{group.name}</p>
      <p className="mb-1">
        {people} {formatCount(group.total)} คน
      </p>
      {steps
        .filter((step) => group.stages[step.key])
        .map((step) => (
          <p key={step.key} className="flex items-center gap-2 whitespace-normal">
            <span
              aria-hidden="true"
              className="size-2.5 flex-none rounded-sm"
              style={{ background: step.color }}
            />
            <span className="flex-1">{keepWords(step.short)}</span>
            <span className="font-semibold">{formatCount(group.stages[step.key] ?? 0)} คน</span>
          </p>
        ))}
    </div>
  );
}

/**
 * How the people of each group split across the stages. The names stand beside the chart, in
 * rows of the same `rowHeight`.
 */
export function StageBarsChart({
  groups,
  people,
  mode,
  rowHeight,
  steps,
  onSelect,
}: {
  groups: readonly StageGroup[];
  people: string;
  steps: readonly StageStep[];
  mode: StageBarsMode;
  rowHeight: number;
  onSelect?: (code: string) => void;
}) {
  const isPercent = mode === 'percent';
  const hasNotes = groups.some((group) => group.note);
  // The library puts no label on a bar of length 0, so the last visible one carries the note
  const getNote = (group: StageGroup | undefined, step: StageStep) =>
    group && steps.findLast(({ key }) => group.stages[key]) === step ? group.note : undefined;
  return (
    <ResponsiveContainer
      width="100%"
      height={groups.length * rowHeight + STAGE_AXIS_HEIGHT}
      minWidth={0}
    >
      <BarChart
        data={[...groups]}
        layout="vertical"
        accessibilityLayer={false}
        barSize={18}
        margin={{ top: 0, right: hasNotes ? NOTE_WIDTH : 20, bottom: 0, left: 12 }}
        onClick={({ activeIndex }) => {
          const group = activeIndex == null ? undefined : groups[Number(activeIndex)];
          if (group) onSelect?.(group.code);
        }}
        className={onSelect && 'cursor-pointer'}
      >
        <CartesianGrid horizontal={false} stroke="#dce2ee" />
        <XAxis
          type="number"
          height={STAGE_AXIS_HEIGHT}
          domain={[0, isPercent ? 100 : 'auto']}
          ticks={isPercent ? [0, 25, 50, 75, 100] : undefined}
          allowDecimals={false}
          tickFormatter={(v: number) => (isPercent ? `${v}%` : formatCount(v))}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis type="category" dataKey="code" hide />
        <Tooltip
          content={<GroupTooltip people={people} steps={steps} />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        {steps.map((step) => (
          <Bar
            key={step.key}
            dataKey={({ stages, total }: StageGroup) =>
              isPercent ? ((stages[step.key] ?? 0) / total) * 100 : (stages[step.key] ?? 0)
            }
            name={step.short}
            stackId="stages"
            fill={step.color}
            stroke="#fff"
            strokeWidth={1}
            isAnimationActive={false}
          >
            {hasNotes && (
              <LabelList
                valueAccessor={(entry: { payload?: StageGroup }) => getNote(entry.payload, step)}
                position="right"
                fill={INK}
                fontSize={14}
                fontWeight={600}
              />
            )}
          </Bar>
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
