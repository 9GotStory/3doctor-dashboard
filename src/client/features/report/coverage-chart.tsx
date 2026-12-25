import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import { COVERAGE_ROW_HEIGHT, type CoverageBand } from './coverage';

const INK = '#161f3d';
const FILL = '#2b3f86';

function BandTooltip({
  active,
  payload,
  total,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: CoverageBand }>;
  total: number;
}) {
  const band = payload?.[0]?.payload;
  if (!active || !band) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{keepWords(band.name)}</p>
      <p>
        อสม. {formatCount(band.volunteers)} คน จาก {formatCount(total)} คน
      </p>
      <p>คิดเป็นร้อยละ {((band.volunteers / total) * 100).toFixed(1)}</p>
    </div>
  );
}

/** อสม. by the share of the people in their care that they have screened. */
export function CoverageChart({ bands }: { bands: readonly CoverageBand[] }) {
  const total = bands.reduce((sum, band) => sum + band.volunteers, 0);
  return (
    <ResponsiveContainer width="100%" height={bands.length * COVERAGE_ROW_HEIGHT} minWidth={0}>
      <BarChart
        data={[...bands]}
        layout="vertical"
        accessibilityLayer={false}
        barSize={16}
        margin={{ top: 0, right: 74, bottom: 0, left: 0 }}
      >
        <XAxis type="number" hide />
        <YAxis
          type="category"
          dataKey="name"
          width={140}
          interval={0}
          tickFormatter={keepWords}
          tick={{ fontSize: 14, fill: INK }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          content={<BandTooltip total={total} />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        <Bar
          dataKey="volunteers"
          fill={FILL}
          radius={[0, 4, 4, 0]}
          // Recharts draws no label on a bar without length, and a true 0 needs its "0 คน"
          minPointSize={0.01}
          isAnimationActive={false}
        >
          <LabelList
            dataKey="volunteers"
            position="right"
            formatter={(v) => `${formatCount(Number(v))}\u00A0คน`}
            style={{ fontSize: 14, fontWeight: 600, fill: INK }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
