import { NCDS_STAGES, type NcdsStage } from '@shared/index';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import { getStageText, stageChartHeight, type NcdsProgress } from '../progress';

const PALE = '#c9d3f0';
const TRACK = '#2f4079';
const BAR = '#f4f6fc';
const LABEL_WIDTH = 430;
const THICKNESS = 16;
/** Below this bar width the full stage name no longer fits above the bar. */
const NARROW_BAR = 330;

interface StageDatum {
  stage: NcdsStage;
  count: number;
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
  isRunning,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: StageDatum;
  wide: boolean;
  isRunning: boolean;
}) {
  if (!row) return null;
  const { name, short } = getStageText(isRunning)[row.stage];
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
        {keepWords(wide || width >= NARROW_BAR ? name : short)}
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
      {wide && (
        <text x={right + 102} y={middle} dy={5} fontSize={15} fill={PALE}>
          {row.percent.toFixed(1)}%
        </text>
      )}
    </g>
  );
}

function StageTooltip({
  active,
  payload,
  isRunning,
}: {
  isRunning: boolean;
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: StageDatum }>;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="max-w-[300px] rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="whitespace-normal text-[15px] font-semibold">
        {keepWords(getStageText(isRunning)[row.stage].name)}
      </p>
      <p>
        อสม. {formatCount(row.count)} คน จาก {formatCount(row.total)} คน
      </p>
      <p>คิดเป็นร้อยละ {row.percent.toFixed(1)}</p>
    </div>
  );
}

/** How many volunteers stand at each stage. */
export function StageChart({
  progress,
  wide,
  isRunning,
}: {
  isRunning: boolean;
  progress: NcdsProgress;
  wide: boolean;
}) {
  const data: StageDatum[] = NCDS_STAGES.map((stage) => ({
    stage,
    count: progress.stages[stage],
    percent: progress.total > 0 ? (progress.stages[stage] / progress.total) * 100 : 0,
    total: progress.total,
  }));

  return (
    <ResponsiveContainer width="100%" height={stageChartHeight(wide)} minWidth={0}>
      <BarChart
        data={data}
        layout="vertical"
        accessibilityLayer={false}
        barCategoryGap={0}
        margin={{ top: 0, right: wide ? 194 : 70, bottom: 0, left: wide ? LABEL_WIDTH : 0 }}
      >
        <XAxis type="number" domain={[0, progress.total]} hide />
        <YAxis type="category" dataKey="stage" hide />
        <Tooltip
          content={<StageTooltip isRunning={isRunning} />}
          cursor={{ fill: 'rgba(255,255,255,.06)', stroke: 'none' }}
        />
        <Bar
          dataKey="total"
          activeBar={false}
          shape={<StageBar isRunning={isRunning} wide={wide} />}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
