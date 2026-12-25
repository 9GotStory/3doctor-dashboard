import { NCDS_STAGES } from '@shared/index';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import { getStageText, type StageGroup } from '../progress';
import { STAGE_AXIS_HEIGHT, STAGE_COLORS } from '../units';

const SOFT = '#525d7a';

export type StageBarsMode = 'percent' | 'count';

function GroupTooltip({
  active,
  payload,
  isRunning,
}: {
  isRunning: boolean;
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: StageGroup }>;
}) {
  const group = payload?.[0]?.payload;
  if (!active || !group) return null;
  return (
    <div className="max-w-[320px] rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{group.name}</p>
      <p className="mb-1">อสม. {formatCount(group.total)} คน</p>
      {NCDS_STAGES.map(
        (stage, i) =>
          group.stages[stage] > 0 && (
            <p key={stage} className="flex items-center gap-2 whitespace-normal">
              <span
                aria-hidden="true"
                className="size-2.5 flex-none rounded-sm"
                style={{ background: STAGE_COLORS[i] }}
              />
              <span className="flex-1">{keepWords(getStageText(isRunning)[stage].short)}</span>
              <span className="font-semibold">{formatCount(group.stages[stage])} คน</span>
            </p>
          ),
      )}
    </div>
  );
}

/**
 * How the volunteers of each group split across the stages. The names stand beside the chart, in
 * rows of the same `rowHeight`.
 */
export function StageBarsChart({
  groups,
  mode,
  rowHeight,
  isRunning,
  onSelect,
}: {
  isRunning: boolean;
  groups: readonly StageGroup[];
  mode: StageBarsMode;
  rowHeight: number;
  onSelect?: (code: string) => void;
}) {
  const isPercent = mode === 'percent';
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
        margin={{ top: 0, right: 20, bottom: 0, left: 12 }}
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
          content={<GroupTooltip isRunning={isRunning} />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        {NCDS_STAGES.map((stage, i) => (
          <Bar
            key={stage}
            dataKey={(group: StageGroup) =>
              isPercent ? (group.stages[stage] / group.total) * 100 : group.stages[stage]
            }
            name={getStageText(isRunning)[stage].short}
            stackId="stages"
            fill={STAGE_COLORS[i]}
            stroke="#fff"
            strokeWidth={1}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
