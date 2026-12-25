import { memo } from 'react';
import { TOP_CITIZENS_BIN } from '@shared/index';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import { CITIZENS_CHART_HEIGHT, formatBin, type CitizensBin } from '../citizens';

const INK = '#161f3d';
const SOFT = '#525d7a';
const FILL = '#2b3f86';
const EVERY_FIFTH = [1, 5, 10, 15, 20, TOP_CITIZENS_BIN];

function BinTooltip({
  active,
  payload,
  budgetYear,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: CitizensBin }>;
  budgetYear: string;
}) {
  const bin = payload?.[0]?.payload;
  if (!active || !bin) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">
        {keepWords(`คัดกรองได้ ${formatBin(bin.citizens)}`)}
      </p>
      <p>
        ปีงบประมาณ {budgetYear} มี อสม. {formatCount(bin.volunteers)} คน
      </p>
      {bin.previous !== null && (
        <p>
          ปีงบประมาณ {Number(budgetYear) - 1} มี อสม. {formatCount(bin.previous)} คน
        </p>
      )}
    </div>
  );
}

/** อสม. by citizens screened this year, with the year before as a stepped line on the same axis. */
export const CitizensChart = memo(function CitizensChart({
  bins,
  budgetYear,
  wide,
}: {
  bins: CitizensBin[];
  budgetYear: string;
  wide: boolean;
}) {
  return (
    <ResponsiveContainer width="100%" height={CITIZENS_CHART_HEIGHT} minWidth={0}>
      <ComposedChart
        data={bins}
        accessibilityLayer={false}
        barCategoryGap={2}
        margin={{ top: 8, right: 12, bottom: 24, left: 0 }}
      >
        <CartesianGrid vertical={false} stroke="#dce2ee" />
        <XAxis
          dataKey="citizens"
          interval={0}
          ticks={wide ? undefined : EVERY_FIFTH}
          tickFormatter={(v: number) => (v === TOP_CITIZENS_BIN ? `${v}+` : String(v))}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={{ stroke: '#bfc8db' }}
          tickLine={false}
          label={{
            value: keepWords('จำนวนประชาชนที่คัดกรองได้ (คน)'),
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
          content={<BinTooltip budgetYear={budgetYear} />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        <Bar dataKey="volunteers" fill={FILL} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        <Line
          dataKey="previous"
          type="step"
          stroke={INK}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
});
