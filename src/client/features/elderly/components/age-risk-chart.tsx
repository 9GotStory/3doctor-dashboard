import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  describeShare,
  formatCount,
  formatShortPercent,
  keepWords,
} from '@/features/overview/format';
import { useIsMobile } from '@/hooks/use-media-query';
import type { AgeRisk } from '../results';
import { SCREENED_COLOR } from '../units';

const INK = '#161f3d';
const SOFT = '#525d7a';

/** Every datum spans the whole height; `AgeBar` draws the share, so a real 0% keeps its figure. */
interface AgeDatum extends AgeRisk {
  whole: number;
}

function AgeBar({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  payload: age,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: AgeDatum;
}) {
  if (!age || age.percent === null) return null;
  const tall = (age.percent / age.whole) * height;
  const top = y + height - tall;
  return (
    <>
      {tall > 0 && (
        <rect
          x={x}
          y={top}
          width={width}
          height={tall}
          rx={Math.min(3, tall / 2)}
          fill={SCREENED_COLOR}
        />
      )}
      <text
        x={x + width / 2}
        y={top - 6}
        textAnchor="middle"
        fontSize={14}
        fontWeight={600}
        fill={INK}
      >
        {formatShortPercent(age.percent)}
      </text>
    </>
  );
}

function AgeTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: AgeDatum }>;
}) {
  const age = payload?.[0]?.payload;
  if (!active || !age) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{keepWords(age.longName)}</p>
      <p>
        {keepWords(
          age.people === 0
            ? 'ไม่มีผู้ที่คัดกรองแล้ว'
            : `พบความเสี่ยง ${formatCount(age.risk)} คน จาก ${formatCount(age.people)} คน`,
        )}
      </p>
      {age.percent !== null && <p>{keepWords(`คิดเป็น${describeShare(age.percent)}`)}</p>}
    </div>
  );
}

/** The share at risk in one dimension, one column per age band. */
export function AgeRiskChart({
  ages,
  scale,
  height,
}: {
  ages: readonly AgeRisk[];
  /** End of the axis in percent. */
  scale: number;
  height: number;
}) {
  const isMobile = useIsMobile();
  const data: AgeDatum[] = ages.map((age) => ({ ...age, whole: scale }));
  return (
    <ResponsiveContainer width="100%" height={height} minWidth={0}>
      <BarChart
        data={data}
        accessibilityLayer={false}
        barCategoryGap={6}
        margin={{ top: 22, right: 4, bottom: 24, left: 0 }}
      >
        <CartesianGrid vertical={false} stroke="#dce2ee" />
        <XAxis
          dataKey="name"
          interval={0}
          // Only the first age of a band fits on a phone
          tickFormatter={(name: string) => (isMobile ? name.replace(/–.*/, '') : name)}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={{ stroke: '#bfc8db' }}
          tickLine={false}
          label={{
            value: isMobile ? 'อายุเริ่มต้นของแต่ละช่วง (ปี)' : 'อายุ (ปี)',
            position: 'bottom',
            offset: 4,
            fontSize: 14,
            fill: SOFT,
          }}
        />
        <YAxis
          width="auto"
          domain={[0, scale]}
          ticks={[0, scale / 2, scale]}
          tickFormatter={(v: number) => `${v}%`}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip content={<AgeTooltip />} cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }} />
        <Bar dataKey="whole" shape={<AgeBar />} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
