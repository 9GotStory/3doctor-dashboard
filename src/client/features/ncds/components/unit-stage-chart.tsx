import { memo } from 'react';
import { NCDS_STAGES } from '@shared/index';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import { getStageText } from '../progress';
import { STAGE_COLORS, UNIT_AXIS_HEIGHT, type UnitProgress } from '../units';

const SOFT = '#525d7a';

export type UnitChartMode = 'percent' | 'count';

function UnitTooltip({
  active,
  payload,
  isRunning,
}: {
  isRunning: boolean;
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: UnitProgress }>;
}) {
  const unit = payload?.[0]?.payload;
  if (!active || !unit) return null;
  return (
    <div className="max-w-[320px] rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{unit.name}</p>
      <p className="mb-1">อสม. {formatCount(unit.total)} คน</p>
      {NCDS_STAGES.map(
        (stage, i) =>
          unit.stages[stage] > 0 && (
            <p key={stage} className="flex items-center gap-2 whitespace-normal">
              <span
                aria-hidden="true"
                className="size-2.5 flex-none rounded-sm"
                style={{ background: STAGE_COLORS[i] }}
              />
              <span className="flex-1">{keepWords(getStageText(isRunning)[stage].short)}</span>
              <span className="font-semibold">{formatCount(unit.stages[stage])} คน</span>
            </p>
          ),
      )}
    </div>
  );
}

/**
 * How the volunteers of each unit split across the stages. The names stand beside the chart as
 * buttons of the same `rowHeight`.
 */
export const UnitStageChart = memo(function UnitStageChart({
  units,
  mode,
  rowHeight,
  isRunning,
  onSelect,
}: {
  isRunning: boolean;
  units: readonly UnitProgress[];
  mode: UnitChartMode;
  rowHeight: number;
  onSelect: (code: string) => void;
}) {
  const isPercent = mode === 'percent';
  return (
    <ResponsiveContainer
      width="100%"
      height={units.length * rowHeight + UNIT_AXIS_HEIGHT}
      minWidth={0}
    >
      <BarChart
        data={[...units]}
        layout="vertical"
        accessibilityLayer={false}
        barSize={18}
        margin={{ top: 0, right: 20, bottom: 0, left: 12 }}
        onClick={({ activeIndex }) => {
          const unit = activeIndex == null ? undefined : units[Number(activeIndex)];
          if (unit) onSelect(unit.code);
        }}
        className="cursor-pointer"
      >
        <CartesianGrid horizontal={false} stroke="#dce2ee" />
        <XAxis
          type="number"
          height={UNIT_AXIS_HEIGHT}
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
          content={<UnitTooltip isRunning={isRunning} />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        {NCDS_STAGES.map((stage, i) => (
          <Bar
            key={stage}
            dataKey={(unit: UnitProgress) =>
              isPercent ? (unit.stages[stage] / unit.total) * 100 : unit.stages[stage]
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
});
