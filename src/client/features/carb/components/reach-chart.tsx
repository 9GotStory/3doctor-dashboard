import { Bar, BarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { describeShare, formatCount, keepWords, NO_DATA_LABEL } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { STAGE_AXIS_HEIGHT } from '@/features/report/stage-groups';
import { TrackBar } from '@/features/report/track-bar';
import type { UnitReach } from '../units';

const INK = '#161f3d';
const SOFT = '#525d7a';
const TODAY = '#d97706';

/** Every datum spans the whole track; `ReachBar` draws the done part, so a real 0% keeps its track. */
interface ReachDatum extends UnitReach {
  whole: 100;
}

function ReachBar({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  payload: unit,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: ReachDatum;
}) {
  if (!unit) return null;
  if (unit.percent === null) {
    return (
      <text x={x + 14} y={y + height / 2} dy={5} fontSize={14} fill={SOFT}>
        {NO_DATA_LABEL}
      </text>
    );
  }
  return (
    <TrackBar
      x={x}
      y={y}
      width={width}
      height={height}
      percent={unit.percent}
      previousPercent={unit.previousPercent}
    />
  );
}

function ReachTooltip({
  active,
  payload,
  previousYear,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ReachDatum }>;
  previousYear: string;
}) {
  const unit = payload?.[0]?.payload;
  if (!active || !unit) return null;
  const { counted, population, percent, countedLastYear, previousPercent, unstated } = unit;
  const lines = [
    counted === null
      ? 'ไม่มีตัวเลขประชาชนที่ได้รับการนับคาร์บ'
      : `ประชาชนได้รับการนับคาร์บ ${formatCount(counted)} คน`,
    population === null ? 'ไม่มีข้อมูลประชากร' : `ประชากรในทะเบียน 3 หมอ ${formatCount(population)} คน`,
    ...(percent === null ? [] : [`คิดเป็น${describeShare(percent)}`]),
    ...(unstated > 0 ? [`ไม่รวมผลงานของ อสม. ${formatCount(unstated)} คนที่ไม่ได้ระบุจำนวน`] : []),
    ...(countedLastYear === null
      ? []
      : [
          `ปีงบประมาณ ${previousYear} นับได้ ${formatCount(countedLastYear)} คน${previousPercent === null ? '' : ` (${describeShare(previousPercent)})`}`,
        ]),
  ];
  return (
    <div className="max-w-[320px] rounded-lg border border-kram-control bg-white px-3.5 py-2.5 text-sm text-kram-ink shadow-lg">
      <p className="text-[15px] font-semibold">{unit.name}</p>
      {lines.map((line) => (
        <p key={line} className="whitespace-normal">
          {keepWords(line)}
        </p>
      ))}
    </div>
  );
}

/**
 * Citizens counted as a share of the population of each unit's area. The names stand beside the
 * chart, in rows of the same `rowHeight` that start at `offset`.
 */
export function ReachChart({
  units,
  year,
  previousYear,
  rowHeight,
  offset,
  onSelect,
}: {
  units: readonly UnitReach[];
  year: FiscalYearProgress;
  previousYear: string;
  rowHeight: number;
  offset: number;
  onSelect: (code: string) => void;
}) {
  const data: ReachDatum[] = units.map((unit) => ({ ...unit, whole: 100 }));
  return (
    <ResponsiveContainer
      width="100%"
      height={offset + units.length * rowHeight + STAGE_AXIS_HEIGHT}
      minWidth={0}
    >
      <BarChart
        data={data}
        layout="vertical"
        accessibilityLayer={false}
        margin={{ top: offset, right: 70, bottom: 0, left: 12 }}
        onClick={({ activeIndex }) => {
          const unit = activeIndex == null ? undefined : units[Number(activeIndex)];
          if (unit) onSelect(unit.code);
        }}
        className="cursor-pointer"
      >
        <XAxis
          type="number"
          height={STAGE_AXIS_HEIGHT}
          domain={[0, 100]}
          ticks={[0, 25, 50, 75, 100]}
          // On a narrow phone only some of them fit; 0% and 100% stay
          interval="preserveStartEnd"
          tickFormatter={(v: number) => `${v}%`}
          tick={{ fontSize: 14, fill: SOFT }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis type="category" dataKey="code" hide />
        <Tooltip
          content={<ReachTooltip previousYear={previousYear} />}
          cursor={{ fill: 'rgba(22,31,61,.05)', stroke: 'none' }}
        />
        <Bar dataKey="whole" shape={<ReachBar />} isAnimationActive={false} />
        {year.isRunning && (
          <ReferenceLine
            x={year.elapsedPercent}
            stroke={TODAY}
            strokeWidth={2}
            label={{
              value: 'วันนี้',
              position: 'top',
              fill: INK,
              fontSize: 14,
              fontWeight: 600,
              offset: 6,
            }}
          />
        )}
      </BarChart>
    </ResponsiveContainer>
  );
}
