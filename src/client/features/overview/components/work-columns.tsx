import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useIsMobile } from '@/hooks/use-media-query';
import { formatCount, keepWords } from '../format';
import { addDays, formatDay, formatFullDay, type WorkColumn } from '../work-by-period';

const SOFT = '#525d7a';

function WorkTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: WorkColumn }>;
}) {
  const column = payload?.[0]?.payload;
  if (!active || !column) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{describeColumn(column)}</p>
      <p>
        {keepWords(
          column.added === null
            ? column.isUnrecorded
              ? 'ยังไม่มีข้อมูลรายวัน'
              : 'ไม่มีการซิงก์ข้อมูล'
            : `เพิ่ม ${formatCount(column.added)} คน`,
        )}
      </p>
      {column.countsFrom && <p>นับจากการซิงก์วันที่ {formatDay(column.countsFrom)}</p>}
    </div>
  );
}

const describeColumn = ({ day, isWeek }: WorkColumn) =>
  isWeek ? `${formatDay(addDays(day, -6))} ถึง ${formatFullDay(day)}` : formatFullDay(day);

/** Work added per day or week. Days from before daily figures were kept are shaded. */
export function WorkColumns({ columns, height }: { columns: WorkColumn[]; height: number }) {
  const isMobile = useIsMobile();
  const hasLabels = columns.length <= (isMobile ? 7 : 14);
  const lastUnrecorded = columns.findLast(({ isUnrecorded }) => isUnrecorded);
  return (
    <ResponsiveContainer width="100%" height={height} minWidth={0}>
      <BarChart
        data={columns}
        accessibilityLayer={false}
        margin={{ top: 22, right: 4, bottom: 0, left: 0 }}
      >
        <CartesianGrid vertical={false} stroke="#dce2ee" />
        {lastUnrecorded && (
          <ReferenceArea
            x1={columns[0]?.label}
            x2={lastUnrecorded.label}
            fill="#e3e8f4"
            fillOpacity={1}
          />
        )}
        <XAxis
          dataKey="label"
          interval="equidistantPreserveStart"
          minTickGap={8}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={{ stroke: '#bfc8db' }}
          tickLine={false}
        />
        <YAxis
          width="auto"
          allowDecimals={false}
          tickCount={4}
          tickFormatter={formatCount}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          content={<WorkTooltip />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        <Bar
          dataKey="added"
          fill="#2b3f86"
          maxBarSize={48}
          radius={[3, 3, 0, 0]}
          isAnimationActive={false}
        >
          {hasLabels && (
            <LabelList
              dataKey="added"
              position="top"
              formatter={(value) => (typeof value === 'number' ? formatCount(value) : '')}
              fontSize={14}
              fill="#161f3d"
            />
          )}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
