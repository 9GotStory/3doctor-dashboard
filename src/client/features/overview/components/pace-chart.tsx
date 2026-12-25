import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { NO_DATA_LABEL } from '../format';
import type { FiscalYearProgress } from '../pace';
import { paceChartHeight, type PaceRow } from './pace-rows';

const PALE = '#c9d3f0';
const TRACK = '#2f4079';
const SURFACE = '#1e2e5c';
const BAR = '#f4f6fc';
const SUB_BAR = '#a9b8e6';
const TODAY = '#f5a524';

/** Every datum spans the whole year; `PaceBar` draws the done part, so a real 0% keeps its track. */
interface PaceDatum extends PaceRow {
  fullYear: 100;
}

function PaceBar({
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
  payload?: PaceDatum;
  wide: boolean;
}) {
  if (!row || row.kind === 'gap') return null;
  const isJob = row.kind === 'job';
  const thickness = isJob ? 16 : 6;
  const top = y + (height - thickness) / 2;
  const middle = y + height / 2;
  const right = x + width;
  const done = ((row.percent ?? 0) / 100) * width;
  const text = isJob ? '#fff' : PALE;
  const weight = isJob ? 600 : 400;

  return (
    <g>
      {row.percent !== null && (
        <rect x={x} y={top} width={width} height={thickness} rx={thickness / 2} fill={TRACK} />
      )}
      {done > 0 && (
        <rect
          x={x}
          y={top}
          // Never wider than the work done, or a tiny share could seem to pass "today"
          width={Math.max(done, 2)}
          height={thickness}
          rx={Math.min(thickness / 2, done / 2)}
          fill={isJob ? BAR : SUB_BAR}
        />
      )}
      {row.previousPercent != null && (
        <circle
          cx={x + (row.previousPercent / 100) * width}
          cy={middle}
          r={isJob ? 7 : 5}
          fill={SURFACE}
          stroke={BAR}
          strokeWidth={2}
        />
      )}
      {row.percent === null ? (
        <text x={right + 12} y={middle} dy={5} fontSize={14} fill={PALE}>
          {NO_DATA_LABEL}
        </text>
      ) : (
        <>
          <text
            x={right + 72}
            y={middle}
            dy={isJob ? 6 : 5}
            textAnchor="end"
            fontSize={isJob ? 18 : 14}
            fontWeight={weight}
            fill={text}
          >
            {row.percent.toFixed(1)}%
          </text>
          {wide && (
            <text x={right + 90} y={middle} dy={5} fontSize={isJob ? 15 : 14} fill={text}>
              {row.note}
            </text>
          )}
        </>
      )}
    </g>
  );
}

function PaceTooltip({
  active,
  payload,
  previousYear,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: PaceDatum }>;
  previousYear: string;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row || row.kind === 'gap' || row.percent === null) return null;
  return (
    <div className="min-w-[200px] rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{row.name}</p>
      <p className="flex justify-between gap-5">
        <span>ทำแล้ว</span>
        <span className="font-semibold">{row.percent.toFixed(1)}%</span>
      </p>
      <p>{row.note}</p>
      {row.previousPercent != null && (
        <p className="flex justify-between gap-5">
          <span>สิ้นปี {previousYear} ทำได้</span>
          <span className="font-semibold">{row.previousPercent.toFixed(1)}%</span>
        </p>
      )}
    </div>
  );
}

/** Progress of each job laid over the months of the fiscal year (ADR-0016). */
export function PaceChart({
  rows,
  progress,
  previousYear,
  wide,
}: {
  rows: readonly PaceRow[];
  progress: FiscalYearProgress;
  previousYear: string;
  wide: boolean;
}) {
  const data: PaceDatum[] = rows.map((row) => ({ ...row, fullYear: 100 }));

  return (
    <ResponsiveContainer width="100%" height={paceChartHeight(rows)} minWidth={0}>
      <BarChart
        data={data}
        layout="vertical"
        accessibilityLayer={false}
        margin={{ top: 4, right: wide ? 284 : 86, bottom: progress.isRunning ? 28 : 6, left: 0 }}
      >
        <CartesianGrid horizontal={false} stroke="#2a3a70" />
        <XAxis
          type="number"
          domain={[0, 100]}
          orientation="top"
          ticks={progress.months.map((m) => m.percent)}
          interval={0}
          axisLine={false}
          tickLine={false}
          tick={({ x, y, index }: { x: number | string; y: number | string; index: number }) =>
            wide || index % 3 === 0 ? (
              <text x={Number(x) + 5} y={Number(y) - 2} fontSize={14} fill={PALE}>
                {progress.months[index]?.label}
              </text>
            ) : (
              <g />
            )
          }
        />
        <YAxis
          type="category"
          dataKey="id"
          width={wide ? 168 : 126}
          interval={0}
          axisLine={false}
          tickLine={false}
          tick={({
            x,
            y,
            payload,
          }: {
            x: number | string;
            y: number | string;
            payload: { value: string };
          }) => {
            const row = data.find((d) => d.id === payload.value);
            if (!row || row.kind === 'gap') return <g />;
            const isJob = row.kind === 'job';
            return (
              <text
                x={Number(x)}
                y={Number(y)}
                dy={5}
                textAnchor="end"
                fontSize={isJob && wide ? 16 : 14}
                fontWeight={isJob ? 600 : 400}
                fill={isJob ? '#fff' : PALE}
              >
                {row.name}
              </text>
            );
          }}
        />
        <Tooltip
          content={<PaceTooltip previousYear={previousYear} />}
          cursor={{ fill: 'rgba(255,255,255,.06)', stroke: 'none' }}
        />
        <Bar dataKey="fullYear" shape={<PaceBar wide={wide} />} isAnimationActive={false} />
        {progress.isRunning && (
          <ReferenceLine
            x={progress.elapsedPercent}
            stroke={TODAY}
            strokeWidth={2}
            label={{
              value: `วันนี้ ${progress.todayLabel}`,
              position: 'bottom',
              fill: '#fff',
              fontSize: 14,
              fontWeight: 600,
              offset: 8,
            }}
          />
        )}
      </BarChart>
    </ResponsiveContainer>
  );
}
