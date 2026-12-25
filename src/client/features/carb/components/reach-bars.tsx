import { lazy, useMemo } from 'react';
import { describeShare, formatCount, keepWords, NO_DATA_LABEL } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { LazyChart } from '@/features/report/lazy-chart';
import { NamedRows } from '@/features/report/named-rows';
import { PaceLegend } from '@/features/report/pace-legend';
import { STAGE_AXIS_HEIGHT } from '@/features/report/stage-groups';
import { UnitNameButton } from '@/features/report/unit-picking';
import { useUnitRowHeight } from '@/features/report/use-unit-pick';
import { buildReach, type CarbUnit, type UnitReach } from '../units';

const ReachChart = lazy(() => import('./reach-chart').then((m) => ({ default: m.ReachChart })));

const showCount = (count: number | null) => (count === null ? NO_DATA_LABEL : formatCount(count));
const showShare = (share: number | null) => (share === null ? NO_DATA_LABEL : describeShare(share));

/** The chart in figures, for screen readers. */
function ReachTable({
  units,
  previousYear,
}: {
  units: readonly UnitReach[];
  previousYear: string;
}) {
  return (
    <div className="sr-only">
      <table>
        <caption>ประชาชนที่ได้รับการนับคาร์บเทียบกับประชากร จำแนกตามหน่วยบริการ</caption>
        <thead>
          <tr>
            <th scope="col">หน่วยบริการ</th>
            <th scope="col">ได้รับการนับคาร์บ (คน)</th>
            <th scope="col">ประชากร (คน)</th>
            <th scope="col">สัดส่วน</th>
            <th scope="col">อสม. ที่ไม่ได้ระบุจำนวน (คน)</th>
            <th scope="col">สัดส่วนเมื่อสิ้นปีงบประมาณ {previousYear}</th>
          </tr>
        </thead>
        <tbody>
          {units.map((unit) => (
            <tr key={unit.code}>
              <th scope="row">{unit.name}</th>
              <td>{showCount(unit.counted)}</td>
              <td>{showCount(unit.population)}</td>
              <td>{showShare(unit.percent)}</td>
              <td>{formatCount(unit.unstated)}</td>
              <td>{showShare(unit.previousPercent)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Citizens counted in each unit against the population of its area, today and last year. */
export function ReachBars({
  units,
  year,
  budgetYear,
  selected,
  onSelect,
}: {
  units: readonly CarbUnit[];
  year: FiscalYearProgress;
  budgetYear: string;
  selected: string;
  onSelect: (code: string) => void;
}) {
  const rows = useMemo(() => buildReach(units), [units]);
  const rowHeight = useUnitRowHeight();
  const previousYear = String(Number(budgetYear) - 1);
  const hasPrevious = rows.some((row) => row.percent !== null && row.previousPercent !== null);
  const unstated = rows.reduce((sum, row) => sum + row.unstated, 0);
  const isAbove = rows.some((row) => Math.max(row.percent ?? 0, row.previousPercent ?? 0) > 100);
  // Room for the word "วันนี้" above the first bar
  const offset = year.isRunning ? 24 : 0;
  return (
    <>
      <p className="mb-3 max-w-[70ch] text-sm text-kram-soft">
        {keepWords(
          'แต่ละแถบแสดงจำนวนประชาชนที่ได้รับการนับคาร์บเป็นร้อยละของประชากรในพื้นที่รับผิดชอบ เรียงจากหน่วยบริการที่มีร้อยละน้อยที่สุด',
        )}
      </p>
      <PaceLegend
        done="ประชาชนที่ได้รับการนับคาร์บ"
        year={year}
        previousYear={hasPrevious ? previousYear : null}
      />
      <div className="mt-2">
        <NamedRows
          rows={rows}
          rowHeight={rowHeight}
          offset={offset}
          selected={selected}
          renderName={(unit) => (
            <UnitNameButton unit={unit} selected={selected} onSelect={onSelect} />
          )}
        >
          <LazyChart height={offset + rows.length * rowHeight + STAGE_AXIS_HEIGHT}>
            <div aria-hidden="true">
              <ReachChart
                units={rows}
                year={year}
                previousYear={previousYear}
                rowHeight={rowHeight}
                offset={offset}
                onSelect={onSelect}
              />
            </div>
          </LazyChart>
        </NamedRows>
      </div>
      <ReachTable units={rows} previousYear={previousYear} />
      <p className="mt-1 max-w-[80ch] text-sm text-kram-soft">
        {keepWords(
          [
            'ใช้ประชากรเป็นฐานเทียบเท่านั้น ไม่ใช่เป้าหมาย',
            ...(year.isRunning
              ? ['เส้นวันนี้ถือว่างานกระจายเท่ากันตลอดปี ใช้ดูจังหวะของงานเท่านั้น']
              : ['ทะเบียน 3 หมอเป็นข้อมูลปัจจุบัน ไม่ใช่ข้อมูลของปีงบประมาณที่เลือก']),
            ...(unstated > 0
              ? [
                  `อสม. ${formatCount(unstated)} คนนับคาร์บให้ประชาชนโดยไม่ได้ระบุจำนวน แถบจึงไม่รวมผลงานของกลุ่มนี้`,
                ]
              : []),
            ...(isAbove
              ? ['ทะเบียนยังไม่ครบทุกคน สัดส่วนจึงเกินร้อยละ 100 ได้ ในกรณีนั้นแถบหรือวงกลมจะอยู่ที่ร้อยละ 100']
              : []),
          ].join(' '),
        )}
      </p>
    </>
  );
}
