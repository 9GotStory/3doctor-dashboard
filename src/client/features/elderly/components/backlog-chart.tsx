import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import { formatBin, formatBinTick } from '@/features/report/head-count-bins';
import { TOP_BACKLOG_BIN, type BacklogBin } from '../backlog';

const SOFT = '#525d7a';
const FILL = '#2b3f86';

function BinTooltip({
  active,
  payload,
  waits,
}: {
  waits: string;
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: BacklogBin }>;
}) {
  const bin = payload?.[0]?.payload;
  if (!active || !bin) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">อสม. {formatCount(bin.volunteers)} คน</p>
      <p>{keepWords(`มี${waits}คนละ ${formatBin(bin.waiting, TOP_BACKLOG_BIN)}`)}</p>
    </div>
  );
}

/** อสม. by the number of people who wait for them. */
export function BacklogChart({
  bins,
  height,
  waits,
}: {
  bins: BacklogBin[];
  height: number;
  /** Whom the columns count per อสม. */
  waits: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={height} minWidth={0}>
      <BarChart
        data={bins}
        accessibilityLayer={false}
        barCategoryGap={2}
        margin={{ top: 8, right: 12, bottom: 24, left: 0 }}
      >
        <CartesianGrid vertical={false} stroke="#dce2ee" />
        <XAxis
          dataKey="waiting"
          // On a narrow phone only some of them fit; the first and the open last one stay
          interval="equidistantPreserveStart"
          tickFormatter={(n: number) => formatBinTick(n, TOP_BACKLOG_BIN)}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={{ stroke: '#bfc8db' }}
          tickLine={false}
          label={{
            value: keepWords(`จำนวน${waits} (คน)`),
            position: 'bottom',
            offset: 4,
            fontSize: 14,
            fill: SOFT,
          }}
        />
        <YAxis
          width="auto"
          allowDecimals={false}
          tickFormatter={formatCount}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          content={<BinTooltip waits={waits} />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        <Bar dataKey="volunteers" fill={FILL} radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
