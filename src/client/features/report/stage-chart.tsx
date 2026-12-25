import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import { stageChartHeight, type StageRow } from './stage-rows';

const PALE = '#c9d3f0';
const TRACK = '#2f4079';
const BAR = '#f4f6fc';
const LABEL_WIDTH = 430;
const THICKNESS = 16;
/** Below this bar width the full stage name no longer fits above the bar. */
const NARROW_BAR = 380;

interface StageDatum extends StageRow {
  percent: number;
  /** Every datum spans the whole track; `StageBar` draws the counted part. */
  total: number;
}

function StageBar({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  payload: row,
  wide,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: StageDatum;
  wide: boolean;
}) {
  if (!row) return null;
  const right = x + width;
  const top = wide ? y + (height - THICKNESS) / 2 : y + height - THICKNESS - 5;
  const middle = top + THICKNESS / 2;
  const filled = row.count > 0 ? Math.max((row.percent / 100) * width, 3) : 0;
  return (
    <g>
      <text
        x={wide ? x - 14 : x + 6}
        y={wide ? middle : y + 19}
        dy={wide ? 5 : 0}
        textAnchor={wide ? 'end' : 'start'}
        fontSize={wide ? 15 : 14}
        fill={PALE}
      >
        {keepWords(wide || width >= NARROW_BAR ? row.name : row.short)}
      </text>
      <rect x={x} y={top} width={width} height={THICKNESS} rx={THICKNESS / 2} fill={TRACK} />
      {filled > 0 && (
        <rect
          x={x}
          y={top}
          width={filled}
          height={THICKNESS}
          rx={Math.min(THICKNESS / 2, filled / 2)}
          fill={BAR}
        />
      )}
      <text
        x={right + (wide ? 88 : 66)}
        y={middle}
        dy={6}
        textAnchor="end"
        fontSize={wide ? 18 : 15}
        fontWeight={600}
        fill="#fff"
      >
        {formatCount(row.count)} คน
      </text>
      <text
        x={wide ? right + 102 : right + 66}
        y={wide ? middle : y + 19}
        dy={wide ? 5 : 0}
        textAnchor={wide ? 'start' : 'end'}
        fontSize={wide ? 15 : 14}
        fill={PALE}
      >
        {row.percent.toFixed(1)}%
      </text>
    </g>
  );
}

function StageTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: StageDatum }>;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="max-w-[300px] rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="whitespace-normal text-[15px] font-semibold">{keepWords(row.name)}</p>
      <p>
        อสม. {formatCount(row.count)} คน จาก {formatCount(row.total)} คน
      </p>
      <p>คิดเป็นร้อยละ {row.percent.toFixed(1)}</p>
    </div>
  );
}

/** How many volunteers stand at each stage. */
export function StageChart({
  rows,
  total,
  wide,
}: {
  rows: readonly StageRow[];
  total: number;
  wide: boolean;
}) {
  const data: StageDatum[] = rows.map((row) => ({
    ...row,
    percent: total > 0 ? (row.count / total) * 100 : 0,
    total,
  }));

  return (
    <ResponsiveContainer width="100%" height={stageChartHeight(rows.length, wide)} minWidth={0}>
      <BarChart
        data={data}
        layout="vertical"
        accessibilityLayer={false}
        barCategoryGap={0}
        margin={{ top: 0, right: wide ? 194 : 70, bottom: 0, left: wide ? LABEL_WIDTH : 0 }}
      >
        <XAxis type="number" domain={[0, total]} hide />
        <YAxis type="category" dataKey="key" hide />
        <Tooltip
          content={<StageTooltip />}
          cursor={{ fill: 'rgba(255,255,255,.06)', stroke: 'none' }}
        />
        <Bar
          dataKey="total"
          activeBar={false}
          shape={<StageBar wide={wide} />}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
