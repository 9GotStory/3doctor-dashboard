import { useMemo } from 'react';
import type { ElderlyResultsResponse } from '@/types/api';
import { formatCount, keepWords } from '@/features/overview/format';
import { SegmentedBar } from '@/features/report/segmented-bar';
import { UnitTracks } from '@/features/report/unit-tracks';
import { useUnitPick, type UnitPick } from '@/features/report/use-unit-pick';
import {
  countWithResult,
  describeResults,
  getShareScale,
  rankDimensions,
  type DimensionRow,
  type ResultsTotal,
} from '../results';
import { SCREENED_COLOR } from '../units';
import { DimensionDetail } from './dimension-detail';
import { ListButton } from '@/features/report/list-button';

const ROW_HEIGHT = 40;

/** Steps of the stage ramp between waiting and screened: darker = more dimensions. */
const RISK_COUNT_SEGMENTS = [
  ['none', 'ผลปกติทุกด้าน', '#6c80c9'],
  ['one', 'พบ 1 ด้าน', '#5268b8'],
  ['two', 'พบ 2 ด้าน', '#3a4f9e'],
  ['threeOrMore', 'พบตั้งแต่ 3 ด้านขึ้นไป', SCREENED_COLOR],
] as const;

/** The chart in figures, for screen readers. */
function DimensionTable({ rows }: { rows: readonly DimensionRow[] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>ผู้ที่คัดกรองแล้วซึ่งพบความเสี่ยงในแต่ละด้าน เรียงจากด้านที่พบมากที่สุด</caption>
        <tbody>
          {rows.map((row) => (
            <tr key={row.code}>
              <th scope="row">{row.name}</th>
              <td>{row.lines.join(' ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Which of the nine dimensions show a risk, and in whom. */
export function DimensionSection({
  total,
  registryStatus,
  budgetYear,
  isRunning,
  pick,
  onOpenDimension,
  onOpenManyRisks,
}: {
  total: ResultsTotal;
  registryStatus: ElderlyResultsResponse['registryStatus'];
  budgetYear: string;
  isRunning: boolean;
  /** The dimension whose detail is open, by its number. */
  pick: UnitPick;
  onOpenDimension: (dimension: number) => void;
  onOpenManyRisks: () => void;
}) {
  const rows = useMemo(() => rankDimensions(total, budgetYear), [total, budgetYear]);
  const scale = useMemo(
    () => getShareScale(rows.flatMap((row) => [row.percent, row.previousPercent])),
    [rows],
  );
  const { unit: picked, select, cardRef } = useUnitPick(rows, rows[0], pick);
  const { riskCounts, screened } = total;
  const people = countWithResult(riskCounts);
  return (
    <section aria-labelledby="elderly-dimensions-heading">
      <h2 id="elderly-dimensions-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords('การคัดกรองพบความเสี่ยงด้านใด และพบในผู้ใด')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeResults(total, rows, isRunning))}</p>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white lg:grid lg:grid-cols-2">
        <div className="min-w-0 px-3 py-4 sm:px-5">
          <h3 className="text-[17px] font-semibold">
            {keepWords('ผู้ที่คัดกรองแล้วพบความเสี่ยงด้านใดบ้าง')}
          </h3>
          <p className="mb-3 mt-1 text-sm text-kram-soft">
            {keepWords('กดที่ด้านใดด้านหนึ่งเพื่อดูรายละเอียดของด้านนั้น')}
          </p>
          <UnitTracks
            units={rows}
            done="ร้อยละของผู้ที่คัดกรองแล้ว"
            year={null}
            previousYear={String(Number(budgetYear) - 1)}
            marker="ผล"
            scale={scale}
            rowHeight={ROW_HEIGHT}
            fill={SCREENED_COLOR}
            selected={picked?.code ?? ''}
            onSelect={select}
          />
          <DimensionTable rows={rows} />
          <p className="mt-2 text-sm text-kram-soft">
            {keepWords('ข้อมูลต้นทางระบุเพียงด้านที่ 1 ถึงด้านที่ 9 ชื่อด้านในหน้านี้เป็นชื่อที่ สสอ.สอง กำหนด')}
          </p>
          <div className="mt-6 space-y-3">
            <SegmentedBar
              title={`ผู้ที่คัดกรองแล้ว ${formatCount(people)} คน จำแนกตามจำนวนด้านที่พบความเสี่ยง`}
              segments={RISK_COUNT_SEGMENTS.map(([key, label, color]) => ({
                label,
                color,
                count: riskCounts[key],
              }))}
            >
              {screened > people && (
                <p className="mt-2 text-sm text-kram-soft">
                  {keepWords(
                    `ไม่รวมผู้ที่คัดกรองแล้วอีก ${formatCount(screened - people)} คน ซึ่งไม่พบความเสี่ยงในด้านที่ทราบผล แต่ยังทราบผลไม่ครบทุกด้าน`,
                  )}
                </p>
              )}
            </SegmentedBar>
            {riskCounts.threeOrMore > 0 && (
              <ListButton
                people={riskCounts.threeOrMore}
                who="ผู้ที่พบความเสี่ยงตั้งแต่ 3 ด้านขึ้นไป"
                onClick={onOpenManyRisks}
              />
            )}
          </div>
        </div>
        {picked && (
          <article
            ref={cardRef}
            aria-label={`รายละเอียดของด้าน${picked.name}`}
            className="min-w-0 scroll-mt-4 border-t border-kram-rule px-3 py-4 sm:px-5 lg:border-l lg:border-t-0"
          >
            <DimensionDetail
              row={picked}
              total={total}
              registryStatus={registryStatus}
              budgetYear={budgetYear}
              onOpenList={() => onOpenDimension(picked.index + 1)}
            />
          </article>
        )}
      </div>
    </section>
  );
}
