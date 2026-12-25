import { TOP_CITIZENS_BIN } from '@shared/index';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import { EVERY_FIFTH_BIN, formatBin, formatBinTick } from '@/features/report/head-count-bins';
import { HEAD_COUNT_CHART_HEIGHT, type HeadCountBin, type YearOfCounts } from '../head-counts';

const SOFT = '#525d7a';

function BinTooltip({
  active,
  payload,
  budgetYear,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: HeadCountBin }>;
  budgetYear: string;
}) {
  const bin = payload?.[0]?.payload;
  if (!active || !bin) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">
        {keepWords(`นับคาร์บให้ประชาชนได้ ${formatBin(bin.citizens)}`)}
      </p>
      <p>{keepWords(`ปีงบประมาณ ${budgetYear} มี อสม. ${formatCount(bin.volunteers)} คน`)}</p>
    </div>
  );
}

/** One fiscal year. Charts under each other line up, because the value axis has a fixed width. */
export function HeadCountChart({
  year,
  color,
  wide,
}: {
  year: YearOfCounts;
  color: string;
  wide: boolean;
}) {
  return (
    <ResponsiveContainer width="100%" height={HEAD_COUNT_CHART_HEIGHT} minWidth={0}>
      <BarChart
        data={year.bins}
        accessibilityLayer={false}
        barCategoryGap={2}
        margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
      >
        <CartesianGrid vertical={false} stroke="#dce2ee" />
        <XAxis
          dataKey="citizens"
          interval={0}
          ticks={wide ? undefined : EVERY_FIFTH_BIN}
          domain={[1, TOP_CITIZENS_BIN]}
          tickFormatter={formatBinTick}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={{ stroke: '#bfc8db' }}
          tickLine={false}
        />
        <YAxis
          width={40}
          allowDecimals={false}
          tickCount={4}
          tickFormatter={formatCount}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          content={<BinTooltip budgetYear={year.budgetYear} />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        <Bar dataKey="volunteers" fill={color} radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
