import { Bar, BarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { describeShare, formatCount, keepWords } from '@/features/overview/format';
import { STAGE_AXIS_HEIGHT } from '@/features/report/stage-groups';
import { TrackBar } from '@/features/report/track-bar';
import type { CoverageGroup } from '../group-coverage';
import { countPeople } from '../progress';
import { SCREENED_COLOR } from '../units';

const INK = '#161f3d';
const SOFT = '#525d7a';

/** Every datum spans the whole track; `GroupBar` draws the screened part. */
interface GroupDatum extends CoverageGroup {
  whole: 100;
}

function GroupBar({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  payload: group,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: GroupDatum;
}) {
  if (!group) return null;
  if (group.percent === null) {
    return (
      <text x={x + 4} y={y + height / 2} dy={5} fontSize={14} fill={SOFT}>
        มีเพียง {formatCount(countPeople(group))} คน
      </text>
    );
  }
  return (
    <TrackBar
      x={x}
      y={y}
      width={width}
      height={height}
      percent={group.percent}
      previousPercent={null}
      fill={SCREENED_COLOR}
    />
  );
}

function GroupTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: GroupDatum }>;
}) {
  const group = payload?.[0]?.payload;
  if (!active || !group) return null;
  return (
    <div className="rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{keepWords(group.longName)}</p>
      <p>
        {keepWords(
          `คัดกรองแล้ว ${formatCount(group.screened)} คน จาก ${formatCount(countPeople(group))} คน`,
        )}
      </p>
      {group.percent !== null && <p>{keepWords(`คิดเป็น${describeShare(group.percent)}`)}</p>}
    </div>
  );
}

/** The share screened of each group, with a line for the share of everybody. */
export function GroupCoverageChart({
  groups,
  overall,
  rowHeight,
}: {
  groups: readonly CoverageGroup[];
  overall: number;
  rowHeight: number;
}) {
  const data: GroupDatum[] = groups.map((group) => ({ ...group, whole: 100 }));
  return (
    <ResponsiveContainer
      width="100%"
      height={groups.length * rowHeight + STAGE_AXIS_HEIGHT}
      minWidth={0}
    >
      <BarChart
        data={data}
        layout="vertical"
        accessibilityLayer={false}
        margin={{ top: 0, right: 70, bottom: 0, left: 0 }}
      >
        <XAxis
          type="number"
          height={STAGE_AXIS_HEIGHT}
          domain={[0, 100]}
          ticks={[0, 50, 100]}
          tickFormatter={(v: number) => `${v}%`}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          type="category"
          dataKey="name"
          width={106}
          interval={0}
          tickFormatter={keepWords}
          tick={{ fontSize: 14, fill: INK }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          content={<GroupTooltip />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        <Bar dataKey="whole" shape={<GroupBar />} isAnimationActive={false} />
        {/* Not amber, which means today. The white edge shows it on a dark bar */}
        <ReferenceLine x={overall} stroke="#fff" strokeWidth={5} />
        <ReferenceLine x={overall} stroke={INK} strokeWidth={2} />
      </BarChart>
    </ResponsiveContainer>
  );
}
