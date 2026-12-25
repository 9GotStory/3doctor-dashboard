import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import { useIsMobile } from '@/hooks/use-media-query';
import { MIXED_COLOR, type ShareBin } from '../record-spread';
import { SCREENED_COLOR } from '../units';

const INK = '#161f3d';
const SOFT = '#525d7a';

function BinBar({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  payload: bin,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: ShareBin;
}) {
  if (!bin || bin.volunteers === 0) return null;
  return (
    <>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={Math.min(3, height / 2)}
        fill={bin.isUniform ? SCREENED_COLOR : MIXED_COLOR}
      />
      {bin.isUniform && (
        <text
          x={x + width / 2}
          y={y - 6}
          textAnchor="middle"
          fontSize={14}
          fontWeight={600}
          fill={INK}
        >
          {formatCount(bin.volunteers)}
        </text>
      )}
    </>
  );
}

function BinTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ShareBin }>;
}) {
  const bin = payload?.[0]?.payload;
  if (!active || !bin) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">อสม. {formatCount(bin.volunteers)} คน</p>
      <p>{keepWords(`บันทึกว่า${bin.longName}`)}</p>
    </div>
  );
}

/** อสม. by the share of the people they screened whom they recorded as at risk. */
export function RecordShareChart({ bins, height }: { bins: ShareBin[]; height: number }) {
  const isMobile = useIsMobile();
  return (
    <ResponsiveContainer width="100%" height={height} minWidth={0}>
      <BarChart
        data={bins}
        accessibilityLayer={false}
        barCategoryGap={2}
        margin={{ top: 22, right: 12, bottom: 24, left: 0 }}
      >
        <CartesianGrid vertical={false} stroke="#dce2ee" />
        <XAxis
          dataKey="name"
          interval={0}
          // A phone has room for the two ends and the middle
          ticks={isMobile ? ['0', '41–50', '100'] : undefined}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={{ stroke: '#bfc8db' }}
          tickLine={false}
          label={{
            value: keepWords('ผู้ที่บันทึกว่าพบความเสี่ยง (ร้อยละ)'),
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
        <Tooltip content={<BinTooltip />} cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }} />
        <Bar dataKey="volunteers" shape={<BinBar />} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
