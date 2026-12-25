import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { describeShare } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import type { CoveragePoint } from '../progress';
import { SCREENED_COLOR } from '../units';

const INK = '#161f3d';
const SOFT = '#525d7a';
const TODAY = '#d97706';
/** Starts of the quarters of the fiscal year, by place in `year.months`. */
const QUARTERS = [0, 3, 6, 9];
/** Two labels closer than this, in points of the scale, would touch. */
const LABEL_GAP = 9;

function DayTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: CoveragePoint }>;
}) {
  const point = payload?.[0]?.payload;
  if (!active || point?.measured === undefined) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{point.dateLabel}</p>
      <p>คัดกรองแล้ว{describeShare(point.measured)}</p>
    </div>
  );
}

/** Words on a white edge, so that a line behind them does not run through the letters. */
function ChartLabel({
  viewBox,
  text,
  anchor,
  dx = 0,
  dy = 0,
  bold = false,
}: {
  viewBox?: { x?: number; y?: number; width?: number; height?: number };
  text: string;
  anchor: 'start' | 'middle' | 'end';
  dx?: number;
  dy?: number;
  bold?: boolean;
}) {
  const { x = 0, y = 0, width = 0, height = 0 } = viewBox ?? {};
  return (
    <text
      x={x + width / 2 + dx}
      y={y + (bold ? 0 : height / 2) + dy}
      textAnchor={anchor}
      fontSize={14}
      fontWeight={bold ? 600 : 400}
      fill={INK}
      stroke="#fff"
      strokeWidth={8}
      strokeLinejoin="round"
      paintOrder="stroke"
    >
      {text}
    </text>
  );
}

export interface FinalShare {
  budgetYear: string;
  percent: number;
}

/** Heights at which the labels of the finals do not touch, highest first. */
function spreadLabels(finals: readonly FinalShare[]): Array<FinalShare & { labelAt: number }> {
  const placed: Array<FinalShare & { labelAt: number }> = [];
  for (const final of finals.toSorted((a, b) => b.percent - a.percent)) {
    const above = placed.at(-1)?.labelAt ?? Infinity;
    placed.push({ ...final, labelAt: Math.min(final.percent, above - LABEL_GAP) });
  }
  return placed;
}

/** Share of the elderly screened from the first to the last day of the fiscal year. */
export function CoverageLineChart({
  points,
  finals,
  percent,
  year,
  height,
}: {
  /** Keep the same array between renders. */
  points: CoveragePoint[];
  finals: readonly FinalShare[];
  /** Today. */
  percent: number;
  year: FiscalYearProgress;
  height: number;
}) {
  const quarters = QUARTERS.flatMap((i) => year.months[i] ?? []);
  const { elapsedPercent } = year;
  const days = points.filter((point) => point.measured !== undefined).length;
  // Height of the plot, without the margin and the axis
  const plotHeight = height - 58;
  return (
    <ResponsiveContainer width="100%" height={height} minWidth={0}>
      <LineChart
        data={points}
        accessibilityLayer={false}
        margin={{ top: 28, right: 14, bottom: 0, left: 0 }}
      >
        <CartesianGrid vertical={false} stroke="#dce2ee" />
        <XAxis
          type="number"
          dataKey="x"
          height={30}
          domain={[0, 100]}
          ticks={[...quarters.map((month) => month.percent), 100]}
          interval={0}
          tickFormatter={(x: number) => {
            const month = quarters.find((m) => m.percent === x);
            return month ? month.label : 'ก.ย.';
          }}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={{ stroke: '#bfc8db' }}
          tickLine={false}
        />
        <YAxis
          width={48}
          domain={[0, 100]}
          ticks={[0, 25, 50, 75, 100]}
          tickFormatter={(v: number) => `${v}%`}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip content={<DayTooltip />} cursor={{ stroke: '#bfc8db' }} />
        <Line
          dataKey="even"
          type="linear"
          connectNulls
          stroke={SOFT}
          strokeWidth={1.5}
          strokeDasharray="2 4"
          dot={false}
          activeDot={false}
          isAnimationActive={false}
        />
        <Line
          dataKey="average"
          type="linear"
          connectNulls
          stroke={SCREENED_COLOR}
          strokeWidth={2}
          strokeDasharray="7 5"
          dot={false}
          activeDot={false}
          isAnimationActive={false}
        />
        {year.isRunning && (
          <ReferenceLine
            x={elapsedPercent}
            stroke={TODAY}
            strokeWidth={2}
            label={
              <ChartLabel
                text={`วันนี้ ${describeShare(percent)}`}
                anchor={elapsedPercent < 15 ? 'start' : elapsedPercent > 85 ? 'end' : 'middle'}
                dy={-9}
                bold
              />
            }
          />
        )}
        <Line
          dataKey="measured"
          type="linear"
          connectNulls
          stroke={SCREENED_COLOR}
          strokeWidth={2.5}
          // Side by side, large dots with a white edge would hide the line
          dot={
            days > 8
              ? { r: 2.5, fill: SCREENED_COLOR, strokeWidth: 0 }
              : { r: 5, fill: SCREENED_COLOR, stroke: '#fff', strokeWidth: 2 }
          }
          activeDot={{ r: 6 }}
          isAnimationActive={false}
        />
        {spreadLabels(finals).map((final) => (
          <ReferenceDot
            key={final.budgetYear}
            x={100}
            y={final.percent}
            r={6.5}
            fill="#fff"
            stroke={INK}
            strokeWidth={2}
            label={
              <ChartLabel
                text={`${final.budgetYear} ${describeShare(final.percent)}`}
                anchor="end"
                dx={-13}
                dy={5 + ((final.percent - final.labelAt) / 100) * plotHeight}
              />
            }
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
