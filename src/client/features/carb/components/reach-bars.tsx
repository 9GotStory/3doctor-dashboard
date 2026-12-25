import { useMemo } from 'react';
import { describeShare, formatCount, keepWords, NO_DATA_LABEL } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import type { TrackedUnit } from '@/features/report/tracked-units';
import { UnitTracks } from '@/features/report/unit-tracks';
import { buildReach, type CarbUnit, type UnitReach } from '../units';

const showCount = (count: number | null) => (count === null ? NO_DATA_LABEL : formatCount(count));
const showShare = (share: number | null) => (share === null ? NO_DATA_LABEL : describeShare(share));

function describeReach(unit: UnitReach, previousYear: string): string[] {
  const { counted, population, percent, countedLastYear, previousPercent, unstated } = unit;
  return [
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
}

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
  const previousYear = String(Number(budgetYear) - 1);
  const rows = useMemo(() => buildReach(units), [units]);
  const tracks = useMemo(
    (): TrackedUnit[] => rows.map((row) => ({ ...row, lines: describeReach(row, previousYear) })),
    [rows, previousYear],
  );
  const unstated = rows.reduce((sum, row) => sum + row.unstated, 0);
  const isAbove = rows.some((row) => Math.max(row.percent ?? 0, row.previousPercent ?? 0) > 100);
  return (
    <>
      <p className="mb-3 max-w-[70ch] text-sm text-kram-soft">
        {keepWords(
          'แต่ละแถบแสดงจำนวนประชาชนที่ได้รับการนับคาร์บเป็นร้อยละของประชากรในพื้นที่รับผิดชอบ เรียงจากหน่วยบริการที่มีร้อยละน้อยที่สุด',
        )}
      </p>
      <UnitTracks
        units={tracks}
        done="ประชาชนที่ได้รับการนับคาร์บ"
        year={year}
        previousYear={previousYear}
        selected={selected}
        onSelect={onSelect}
      />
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
