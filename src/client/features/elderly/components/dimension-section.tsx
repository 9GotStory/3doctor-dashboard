import { useMemo } from 'react';
import type { ElderlyResultsResponse } from '@/types/api';
import { formatCount, keepWords } from '@/features/overview/format';
import { SegmentedBar } from '@/features/report/segmented-bar';
import { UnitTracks } from '@/features/report/unit-tracks';
import { useUnitPick, type UnitPick } from '@/features/report/use-unit-pick';
import {
  countWithResult,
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
  ['threeOrMore', 'พบ 3 ด้านขึ้นไป', SCREENED_COLOR],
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
  pick,
  onOpenDimension,
  onOpenManyRisks,
  onRetry,
  isRetrying,
}: {
  total: ResultsTotal;
  registryStatus: ElderlyResultsResponse['registryStatus'];
  budgetYear: string;
  /** The dimension whose detail is open, by its number. */
  pick: UnitPick;
  onOpenDimension: (dimension: number) => void;
  onOpenManyRisks: () => void;
  /** Loads the results again, for a registry that could not be read. */
  onRetry: () => unknown;
  isRetrying: boolean;
}) {
  const rows = useMemo(() => rankDimensions(total, budgetYear), [total, budgetYear]);
  const scale = useMemo(
    () => getShareScale(rows.flatMap((row) => [row.percent, row.previousPercent])),
    [rows],
  );
  const { unit: picked, select, cardRef } = useUnitPick(rows, rows[0], pick);
  const { riskCounts } = total;
  const people = countWithResult(riskCounts);
  return (
    <section aria-labelledby="elderly-dimensions-heading" tabIndex={-1} className="outline-none">
      <h2 id="elderly-dimensions-heading" className="text-xl font-semibold lg:text-2xl">
        ความเสี่ยงที่พบ
      </h2>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white lg:grid lg:grid-cols-2">
        <div className="min-w-0 px-3 py-4 sm:px-5">
          <h3 className="mb-3 text-[17px] font-semibold">{keepWords('สัดส่วนที่พบความเสี่ยงรายด้าน')}</h3>
          <UnitTracks
            units={rows}
            done="พบความเสี่ยง"
            year={null}
            previousYear={String(Number(budgetYear) - 1)}
            scale={scale}
            rowHeight={ROW_HEIGHT}
            fill={SCREENED_COLOR}
            selected={picked?.code ?? ''}
            onSelect={select}
          />
          <DimensionTable rows={rows} />
          <div className="mt-6 space-y-3">
            <SegmentedBar
              title={`ผู้ที่ทราบผล ${formatCount(people)} คน ตามจำนวนด้านที่พบความเสี่ยง`}
              segments={RISK_COUNT_SEGMENTS.map(([key, label, color]) => ({
                label,
                color,
                count: riskCounts[key],
              }))}
            />
            {riskCounts.threeOrMore > 0 && (
              <ListButton
                people={riskCounts.threeOrMore}
                who="ผู้ที่พบความเสี่ยง 3 ด้านขึ้นไป"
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
              onOpenList={() => onOpenDimension(picked.index + 1)}
              onRetry={onRetry}
              isRetrying={isRetrying}
            />
          </article>
        )}
      </div>
    </section>
  );
}
