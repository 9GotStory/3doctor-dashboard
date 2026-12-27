import { lazy, useMemo, useState } from 'react';
import { formatCount, keepWords } from '@/features/overview/format';
import { LazyChart } from '@/features/report/lazy-chart';
import { StageBars, StageLegend } from '@/features/report/stage-bars';
import type { StageStep } from '@/features/report/stage-groups';
import { ChoiceButtons } from '@/features/report/unit-picking';
import { useUnitRowHeight } from '@/features/report/use-unit-pick';
import {
  buildShareBins,
  buildUniformGroups,
  MIXED_COLOR,
  UNIFORM_STEPS,
  type ShareBin,
} from '../record-spread';
import type { ResultsTotal, ResultsUnit } from '../results';
import { SCREENED_COLOR } from '../units';

const RecordShareChart = lazy(() =>
  import('./record-share-chart').then((m) => ({ default: m.RecordShareChart })),
);

const CHART_HEIGHT = 280;

const BIN_STEPS: readonly StageStep[] = [
  { key: 'uniform', short: 'บันทึกผลเหมือนกันทุกคน', color: SCREENED_COLOR },
  { key: 'mixed', short: 'บันทึกทั้งผลปกติและพบความเสี่ยง', color: MIXED_COLOR },
];

/** The histogram in figures, for screen readers. */
function BinTable({ bins }: { bins: readonly ShareBin[] }) {
  return (
    <div className="sr-only">
      <table>
        <caption>จำนวน อสม. จำแนกตามสัดส่วนของผู้ที่บันทึกว่าพบความเสี่ยง</caption>
        <tbody>
          {bins.map((bin) => (
            <tr key={bin.name}>
              <th scope="row">{bin.longName}</th>
              <td>อสม. {formatCount(bin.volunteers)} คน</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SpreadView({
  riskShares,
  compared,
}: {
  riskShares: readonly number[];
  /** อสม. with enough people to compare. */
  compared: number;
}) {
  const bins = useMemo(() => buildShareBins(riskShares), [riskShares]);
  return (
    <>
      <h3 className="mb-3 text-[17px] font-semibold">
        {keepWords(`อสม. ${formatCount(compared)} คน ตามสัดส่วนผู้ที่บันทึกว่าพบความเสี่ยง`)}
      </h3>
      <StageLegend steps={BIN_STEPS} />
      <LazyChart height={CHART_HEIGHT}>
        <div aria-hidden="true">
          <RecordShareChart bins={bins} height={CHART_HEIGHT} />
        </div>
      </LazyChart>
      <BinTable bins={bins} />
    </>
  );
}

function UnitView({ units }: { units: readonly ResultsUnit[] }) {
  const { groups } = useMemo(() => buildUniformGroups(units), [units]);
  const rowHeight = useUnitRowHeight();
  if (groups.length === 0) {
    return <p className="py-2 text-[15px]">{keepWords('ไม่มี อสม. ที่บันทึกผลเหมือนกันทุกคน')}</p>;
  }
  return (
    <>
      <h3 className="mb-3 text-[17px] font-semibold">{keepWords('อสม. ที่บันทึกผลเหมือนกันทุกคน')}</h3>
      <StageLegend steps={UNIFORM_STEPS} />
      <StageBars
        groups={groups}
        people="อสม. ที่บันทึกผลเหมือนกันทุกคน"
        caption="จำนวน อสม. ที่บันทึกผลเหมือนกันทุกคน"
        groupHeading="หน่วยบริการ"
        steps={UNIFORM_STEPS}
        mode="count"
        rowHeight={rowHeight}
      />
    </>
  );
}

/** How the results spread over the อสม. who recorded them. Never names one. */
export function RecordSection({
  total: { screeners, riskShares },
  units,
}: {
  total: Pick<ResultsTotal, 'screeners' | 'riskShares'>;
  units: readonly ResultsUnit[];
}) {
  const [view, setView] = useState<'all' | 'units'>('all');
  if (screeners.compared === 0) return null;
  // With several units on view as well: one unit alone compares nothing
  const hasUnits = units.filter((unit) => unit.unitCode !== '').length > 1;
  return (
    <section aria-labelledby="elderly-records-heading">
      <h2 id="elderly-records-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords('การบันทึกผลของ อสม.')}
      </h2>
      <div className="mt-4 rounded-xl border border-kram-rule bg-white px-3 py-4 sm:px-5">
        {hasUnits && (
          <div className="mb-4">
            <ChoiceButtons
              label="มุมมอง"
              options={[
                ['all', 'ภาพรวม'],
                ['units', 'รายหน่วยบริการ'],
              ]}
              value={view}
              onChange={setView}
            />
          </div>
        )}
        {hasUnits && view === 'units' ? (
          <UnitView units={units} />
        ) : (
          <SpreadView riskShares={riskShares} compared={screeners.compared} />
        )}
      </div>
    </section>
  );
}
