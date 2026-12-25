import { Bar, BarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { itemPaceChartHeight, type ItemPace } from './item-pace';
import { TrackBar } from './track-bar';

const INK = '#161f3d';
const SOFT = '#525d7a';
const TODAY = '#d97706';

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
  return (
    <g>
      <TrackBar
        x={x}
        y={y}
        width={width}
        height={height}
        percent={row.percent}
        previousPercent={row.previousPercent}
      />
      {wide && (
        <text x={x + width + 82} y={y + height / 2} dy={5} fontSize={14} fill={SOFT}>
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
export function ItemPaceChart({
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
          dataKey={(row: ItemDatum) => (wide ? row.name : (row.short ?? row.name))}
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
}
