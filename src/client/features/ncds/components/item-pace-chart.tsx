import { memo } from 'react';
import { Bar, BarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { itemPaceChartHeight, type ItemPace } from '../progress';

const INK = '#161f3d';
const SOFT = '#525d7a';
const FILL = '#2b3f86';
const TRACK = '#e1e6f2';
const TODAY = '#d97706';
const THICKNESS = 14;

/** Every datum spans the whole track; `ItemBar` draws the done part, so a real 0% keeps its track. */
interface ItemDatum extends ItemPace {
  whole: 100;
}

function ItemBar({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  payload: row,
  wide,
  total,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: ItemDatum;
  wide: boolean;
  total: number;
}) {
  if (!row) return null;
  const top = y + (height - THICKNESS) / 2;
  const middle = y + height / 2;
  const right = x + width;
  const done = (row.percent / 100) * width;
  return (
    <g>
      <rect x={x} y={top} width={width} height={THICKNESS} rx={THICKNESS / 2} fill={TRACK} />
      {done > 0 && (
        <rect
          x={x}
          y={top}
          // Never wider than the work done, or a tiny share could seem to pass "today"
          width={Math.max(done, 2)}
          height={THICKNESS}
          rx={Math.min(THICKNESS / 2, done / 2)}
          fill={FILL}
        />
      )}
      {row.previousPercent !== null && (
        <circle
          cx={x + (row.previousPercent / 100) * width}
          cy={middle}
          r={6.5}
          fill="#fff"
          stroke={INK}
          strokeWidth={2}
        />
      )}
      <text
        x={right + 66}
        y={middle}
        dy={5}
        textAnchor="end"
        fontSize={16}
        fontWeight={600}
        fill={INK}
      >
        {row.percent.toFixed(1)}%
      </text>
      {wide && (
        <text x={right + 82} y={middle} dy={5} fontSize={14} fill={SOFT}>
          {formatCount(row.done)} คน จาก {formatCount(total)} คน
        </text>
      )}
    </g>
  );
}

function ItemTooltip({
  active,
  payload,
  total,
  previousYear,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ItemDatum }>;
  total: number;
  previousYear: string;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{keepWords(row.name)}</p>
      <p>
        อสม. ทำแล้ว {formatCount(row.done)} คน จาก {formatCount(total)} คน
      </p>
      <p>คิดเป็นร้อยละ {row.percent.toFixed(1)}</p>
      {row.previousPercent !== null && (
        <p>
          สิ้นปีงบประมาณ {previousYear} ทำได้ร้อยละ {row.previousPercent.toFixed(1)}
        </p>
      )}
    </div>
  );
}

/** Share of volunteers who did each item, against today and against how last year ended. */
export const ItemPaceChart = memo(function ItemPaceChart({
  items,
  total,
  progress,
  previousYear,
  wide,
}: {
  items: readonly ItemPace[];
  total: number;
  progress: FiscalYearProgress;
  previousYear: string;
  wide: boolean;
}) {
  const data: ItemDatum[] = items.map((item) => ({ ...item, whole: 100 }));
  return (
    <ResponsiveContainer width="100%" height={itemPaceChartHeight(items.length)} minWidth={0}>
      <BarChart
        data={data}
        layout="vertical"
        accessibilityLayer={false}
        margin={{ top: 24, right: wide ? 250 : 70, bottom: 0, left: 0 }}
      >
        <XAxis
          type="number"
          domain={[0, 100]}
          ticks={[0, 25, 50, 75, 100]}
          tickFormatter={(v: number) => `${v}%`}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          type="category"
          dataKey="name"
          width={wide ? 150 : 124}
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
          }) => (
            <text
              x={Number(x)}
              y={Number(y)}
              dy={5}
              textAnchor="end"
              fontSize={wide ? 15 : 14}
              fill={INK}
            >
              {keepWords(payload.value)}
            </text>
          )}
        />
        <Tooltip
          content={<ItemTooltip total={total} previousYear={previousYear} />}
          cursor={{ fill: 'rgba(22,31,61,.04)', stroke: 'none' }}
        />
        <Bar
          dataKey="whole"
          shape={<ItemBar wide={wide} total={total} />}
          isAnimationActive={false}
        />
        {progress.isRunning && (
          <ReferenceLine
            x={progress.elapsedPercent}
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
});
