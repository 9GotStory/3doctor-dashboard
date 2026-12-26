import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCount } from '@/features/overview/format';
import { getAxisEnd, type AgeRow } from '../population';
import { AGE_COLORS, UNDER60_COLOR } from './chart-colors';

const INK = '#161f3d';
const SOFT = '#525d7a';
const NAME_WIDTH = 72;
/** Room for half of the last figure on the axis. */
const EDGE = 20;

function AgeTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: AgeRow }>;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">อายุ {row.longName}</p>
      <p>ชาย {formatCount(row.male)} คน</p>
      <p>หญิง {formatCount(row.female)} คน</p>
      {row.unstated > 0 && <p>ไม่ระบุเพศ {formatCount(row.unstated)} คน</p>}
    </div>
  );
}

/** Men to the left and women to the right of one middle line, the oldest at the top. */
export function AgePyramidChart({ rows, height }: { rows: AgeRow[]; height: number }) {
  const end = getAxisEnd(Math.max(...rows.flatMap((row) => [row.male, row.female])));
  const colors = rows.map((row) => (
    <Cell key={row.from} fill={row.isAged60 ? AGE_COLORS.aged60 : UNDER60_COLOR} />
  ));
  return (
    <>
      <div
        className="flex text-center text-[15px] font-semibold"
        style={{ paddingLeft: NAME_WIDTH, paddingRight: EDGE }}
      >
        <span className="flex-1">ชาย</span>
        <span className="flex-1">หญิง</span>
      </div>
      <ResponsiveContainer width="100%" height={height} minWidth={0}>
        <BarChart
          data={rows}
          layout="vertical"
          stackOffset="sign"
          accessibilityLayer={false}
          barCategoryGap={2}
          margin={{ top: 4, right: EDGE, bottom: 0, left: 0 }}
        >
          <CartesianGrid horizontal={false} stroke="#dce2ee" />
          <XAxis
            type="number"
            domain={[-end, end]}
            ticks={[-end, -end / 2, 0, end / 2, end]}
            // Men are drawn as negative numbers, and nobody is minus one person
            tickFormatter={(value: number) => formatCount(Math.abs(value))}
            tick={{ fontSize: 14, fill: SOFT }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={NAME_WIDTH}
            interval={0}
            tick={{ fontSize: 14, fill: INK }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            content={<AgeTooltip />}
            cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
          />
          <Bar dataKey="left" stackId="sex" isAnimationActive={false}>
            {colors}
          </Bar>
          <Bar dataKey="female" stackId="sex" isAnimationActive={false}>
            {colors}
          </Bar>
          <ReferenceLine x={0} stroke="#fff" strokeWidth={2} />
        </BarChart>
      </ResponsiveContainer>
    </>
  );
}
