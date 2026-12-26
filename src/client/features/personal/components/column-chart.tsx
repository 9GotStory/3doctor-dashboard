import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCount, keepWords } from '@/features/overview/format';
import { useIsMobile } from '@/hooks/use-media-query';
import type { CountColumn } from '../doctors';
import { COLUMN_COLORS } from './chart-colors';

const SOFT = '#525d7a';

function ColumnTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: CountColumn }>;
}) {
  const column = payload?.[0]?.payload;
  if (!active || !column) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{keepWords(column.longName)}</p>
      <p>{keepWords(`อสม. ${formatCount(column.count)} คน`)}</p>
    </div>
  );
}

/** Volunteers per bin or age band, with the figure on every column. */
export function ColumnChart({ columns, height }: { columns: CountColumn[]; height: number }) {
  const isMobile = useIsMobile();
  return (
    <ResponsiveContainer width="100%" height={height} minWidth={0}>
      <BarChart
        data={columns}
        accessibilityLayer={false}
        barCategoryGap={2}
        margin={{ top: 22, right: 4, bottom: 0, left: isMobile ? 4 : 0 }}
      >
        <CartesianGrid vertical={false} stroke="#dce2ee" />
        <XAxis
          dataKey="name"
          interval="equidistantPreserveStart"
          minTickGap={4}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={{ stroke: '#bfc8db' }}
          tickLine={false}
        />
        <YAxis
          // The figures are on the columns, which need the room on a phone
          hide={isMobile}
          width="auto"
          allowDecimals={false}
          tickCount={4}
          tickFormatter={formatCount}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          content={<ColumnTooltip />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        <Bar dataKey="count" radius={[3, 3, 0, 0]} isAnimationActive={false}>
          {columns.map(({ name, isMarked }) => (
            <Cell key={name} fill={isMarked ? COLUMN_COLORS.marked : COLUMN_COLORS.plain} />
          ))}
          <LabelList
            dataKey="count"
            position="top"
            formatter={(value) => formatCount(Number(value))}
            fontSize={14}
            fill="#161f3d"
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
