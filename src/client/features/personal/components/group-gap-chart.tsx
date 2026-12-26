import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount } from '@/features/overview/format';
import { useIsMobile } from '@/hooks/use-media-query';
import type { PersonalPopulationResponse } from '@/types/api';
import { GROUPED, UNGROUPED } from './chart-colors';

type AgeYear = PersonalPopulationResponse['dependencyByAge'][number];

const SOFT = '#525d7a';

function YearTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: AgeYear }>;
}) {
  const year = payload?.[0]?.payload;
  if (!active || !year) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">อายุ {year.age} ปี</p>
      <p>
        {GROUPED.name} {formatCount(year.withGroup)} คน
      </p>
      <p>
        {UNGROUPED.name} {formatCount(year.withoutGroup)} คน
      </p>
    </div>
  );
}

/** People with and without a dependency group, one column per year of age. */
export function GroupGapChart({ years, height }: { years: AgeYear[]; height: number }) {
  const isMobile = useIsMobile();
  return (
    <ResponsiveContainer width="100%" height={height} minWidth={0}>
      <BarChart
        data={years}
        accessibilityLayer={false}
        barCategoryGap={3}
        margin={{ top: 8, right: 4, bottom: 24, left: 0 }}
      >
        <CartesianGrid vertical={false} stroke="#dce2ee" />
        <XAxis
          dataKey="age"
          // A phone has room for every second age
          interval={isMobile ? 1 : 0}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={{ stroke: '#bfc8db' }}
          tickLine={false}
          label={{ value: 'อายุ (ปี)', position: 'bottom', offset: 4, fontSize: 14, fill: SOFT }}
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
          content={<YearTooltip />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        <Bar
          dataKey="withGroup"
          stackId="people"
          fill={GROUPED.color}
          stroke={GROUPED.color}
          isAnimationActive={false}
        />
        <Bar
          dataKey="withoutGroup"
          stackId="people"
          fill={UNGROUPED.color}
          stroke={UNGROUPED.edge}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
