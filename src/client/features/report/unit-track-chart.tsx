import { Bar, BarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { keepWords, NO_DATA_LABEL } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { STAGE_AXIS_HEIGHT } from './stage-groups';
import { TrackBar } from './track-bar';
import { TRACK_NOTE_WIDTH, type TrackedUnit } from './tracked-units';

const INK = '#161f3d';
const SOFT = '#525d7a';
const TODAY = '#d97706';
/** 0%, 10% and so on. */
const getTens = (scale: number) => Array.from({ length: scale / 10 + 1 }, (_, i) => i * 10);

/** Room that `TrackBar` needs for its figure. */
const FIGURE_WIDTH = 70;

/** Every datum spans the whole track; `UnitBar` draws the done part, so a real 0% keeps its track. */
interface UnitDatum extends TrackedUnit {
  whole: number;
}

function UnitBar({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  payload: unit,
  fill,
  scale,
  hasNotes,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: UnitDatum;
  fill: string;
  scale: number;
  hasNotes: boolean;
}) {
  if (!unit) return null;
  if (unit.percent === null) {
    return (
      <text x={x + 14} y={y + height / 2} dy={5} fontSize={14} fill={SOFT}>
        {NO_DATA_LABEL}
      </text>
    );
  }
  return (
    <>
      <TrackBar
        x={x}
        y={y}
        width={width}
        height={height}
        percent={unit.percent}
        previousPercent={unit.previousPercent}
        scale={scale}
        fill={fill}
      />
      {hasNotes && (
        <text x={x + width + 82} y={y + height / 2} dy={5} fontSize={14} fill={SOFT}>
          {unit.note}
        </text>
      )}
    </>
  );
}

function UnitTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: UnitDatum }>;
}) {
  const unit = payload?.[0]?.payload;
  if (!active || !unit) return null;
  return (
    <div className="max-w-[320px] rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{unit.name}</p>
      {unit.lines.map((line) => (
        <p key={line} className="whitespace-normal">
          {keepWords(line)}
        </p>
      ))}
    </div>
  );
}

/**
 * One share per service unit, or of another kind of row, against the "today" line. The names stand beside the chart, in rows of
 * the same `rowHeight` that start at `offset`.
 */
export function UnitTrackChart({
  units,
  year,
  rowHeight,
  offset,
  fill,
  scale,
  hasNotes,
  onSelect,
}: {
  units: readonly TrackedUnit[];
  /** `null` = a share that is not measured against the time of the year. */
  year: FiscalYearProgress | null;
  rowHeight: number;
  offset: number;
  fill: string;
  /** End of the axis in percent. */
  scale: number;
  /** Leaves room for `TrackedUnit.note`. */
  hasNotes: boolean;
  onSelect: (code: string) => void;
}) {
  const data: UnitDatum[] = units.map((unit) => ({ ...unit, whole: scale }));
  return (
    <ResponsiveContainer
      width="100%"
      height={offset + units.length * rowHeight + STAGE_AXIS_HEIGHT}
      minWidth={0}
    >
      <BarChart
        data={data}
        layout="vertical"
        accessibilityLayer={false}
        margin={{
          top: offset,
          right: FIGURE_WIDTH + (hasNotes ? TRACK_NOTE_WIDTH : 0),
          bottom: 0,
          left: 12,
        }}
        onClick={({ activeIndex }) => {
          const unit = activeIndex == null ? undefined : units[Number(activeIndex)];
          if (unit) onSelect(unit.code);
        }}
        className="cursor-pointer"
      >
        <XAxis
          type="number"
          height={STAGE_AXIS_HEIGHT}
          domain={[0, scale]}
          ticks={scale === 100 ? [0, 25, 50, 75, 100] : getTens(scale)}
          // On a narrow phone only some of them fit; 0% and 100% stay
          interval="preserveStartEnd"
          tickFormatter={(v: number) => `${v}%`}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis type="category" dataKey="code" hide />
        <Tooltip
          content={<UnitTooltip />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        <Bar
          dataKey="whole"
          shape={<UnitBar fill={fill} scale={scale} hasNotes={hasNotes} />}
          isAnimationActive={false}
        />
        {year?.isRunning && (
          <ReferenceLine
            x={year.elapsedPercent}
            stroke={TODAY}
            strokeWidth={2}
            label={{
              value: 'วันนี้',
              position: 'top',
              fill: INK,
              fontSize: 14,
              fontWeight: 600,
              offset: 6,
            }}
          />
        )}
      </BarChart>
    </ResponsiveContainer>
  );
}
