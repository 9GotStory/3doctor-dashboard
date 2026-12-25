import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useMediaQuery } from '@/hooks/use-media-query';
import { formatCount } from '@/features/overview/format';
import { LOAD_CHART_HEIGHT, type LoadBand } from '../care';

const INK = '#161f3d';
const SOFT = '#525d7a';
const FILL = '#2b3f86';

function BandTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: LoadBand }>;
}) {
  const band = payload?.[0]?.payload;
  if (!active || !band) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">ดูแล{band.range}</p>
      {band.percent === null ? (
        <p>ไม่มี อสม. ในกลุ่มนี้</p>
      ) : (
        <>
          <p>
            เริ่มงาน {formatCount(band.started)} คน จาก {formatCount(band.volunteers)} คน
          </p>
          <p>คิดเป็นร้อยละ {band.percent.toFixed(1)}</p>
        </>
      )}
    </div>
  );
}

/** Two lines under each column: the band, then how many อสม. it holds. */
function BandTick({
  x = 0,
  y = 0,
  index = 0,
  bands,
  isNarrow,
}: {
  x?: number | string;
  y?: number | string;
  index?: number;
  bands: readonly LoadBand[];
  isNarrow: boolean;
}) {
  const band = bands[index];
  if (!band) return null;
  return (
    <g transform={`translate(${x},${y})`} textAnchor="middle" fontSize={14}>
      <text dy={12} fill={INK}>
        {band.label}
      </text>
      <text dy={31} fill={SOFT}>
        {formatCount(band.volunteers)}
        {!isNarrow && ' คน'}
      </text>
    </g>
  );
}

/** Share of อสม. who have started, by how many people aged 35 and over they look after. */
export function LoadChart({ bands }: { bands: readonly LoadBand[] }) {
  // Columns are too close on a phone for the units and the scale; the labels state every value
  const isNarrow = useMediaQuery('(max-width: 479px)');
  return (
    <ResponsiveContainer width="100%" height={LOAD_CHART_HEIGHT} minWidth={0}>
      <BarChart
        data={[...bands]}
        accessibilityLayer={false}
        barCategoryGap="24%"
        margin={{ top: 22, right: 4, bottom: 0, left: 0 }}
      >
        <CartesianGrid vertical={false} stroke="#dce2ee" />
        <XAxis
          dataKey="label"
          interval={0}
          height={44}
          tick={<BandTick bands={bands} isNarrow={isNarrow} />}
          axisLine={{ stroke: '#bfc8db' }}
          tickLine={false}
        />
        <YAxis
          hide={isNarrow}
          width="auto"
          domain={[0, 100]}
          ticks={[0, 25, 50, 75, 100]}
          tickFormatter={(v: number) => `${v}%`}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          content={<BandTooltip />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        <Bar dataKey="percent" fill={FILL} radius={[4, 4, 0, 0]} isAnimationActive={false}>
          <LabelList
            dataKey="percent"
            position="top"
            formatter={(v) => (typeof v === 'number' ? v.toFixed(1) : '')}
            style={{ fontSize: 14, fontWeight: 600, fill: INK }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
