import { lazy, useMemo, useState } from 'react';
import { MIN_COMPARED_PEOPLE } from '@shared/index';
import { formatCount, keepWords } from '@/features/overview/format';
import { LazyChart } from '@/features/report/lazy-chart';
import { StageBars, StageLegend } from '@/features/report/stage-bars';
import type { StageStep } from '@/features/report/stage-groups';
import { ChoiceButtons } from '@/features/report/unit-picking';
import { useUnitRowHeight } from '@/features/report/use-unit-pick';
import {
  buildShareBins,
  buildUniformGroups,
  describeRecords,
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
  { key: 'uniform', short: 'อสม. ที่บันทึกผลเหมือนกันทุกคน', color: SCREENED_COLOR },
  { key: 'mixed', short: 'อสม. ที่บันทึกทั้งผลปกติและพบความเสี่ยง', color: MIXED_COLOR },
];

const WHO = `ที่คัดกรองตั้งแต่ ${MIN_COMPARED_PEOPLE} คนขึ้นไป`;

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

function SpreadView({ riskShares }: { riskShares: readonly number[] }) {
  const bins = useMemo(() => buildShareBins(riskShares), [riskShares]);
  return (
    <>
      <p className="mb-3 max-w-[90ch] text-sm text-kram-soft">
        {keepWords(
          'แต่ละแท่งนับ อสม. ตามร้อยละของผู้สูงอายุที่ตนคัดกรองแล้วบันทึกว่าพบความเสี่ยง แกนตั้งคือจำนวน อสม.',
        )}
      </p>
      <StageLegend steps={BIN_STEPS} />
      <LazyChart height={CHART_HEIGHT}>
        <div aria-hidden="true">
          <RecordShareChart bins={bins} height={CHART_HEIGHT} />
        </div>
      </LazyChart>
      <BinTable bins={bins} />
      <p className="mt-3 max-w-[90ch] text-sm text-kram-soft">
        {keepWords(
          `นับเฉพาะ อสม. ${WHO} และนับเฉพาะผู้สูงอายุที่ทราบผล อสม. ที่คัดกรองไม่ถึง 10 คนไม่มีทางอยู่ในช่วงร้อยละ 1 ถึง 10 และร้อยละ 91 ถึง 99 สองช่วงนี้จึงมักมีน้อยกว่าช่วงอื่น`,
        )}
      </p>
    </>
  );
}

function UnitView({ units }: { units: readonly ResultsUnit[] }) {
  const { groups, others } = useMemo(() => buildUniformGroups(units), [units]);
  const rowHeight = useUnitRowHeight();
  if (groups.length === 0) {
    return (
      <p className="py-2 text-[15px]">
        {keepWords(`ไม่มีหน่วยบริการใดที่มี อสม. ${WHO}แล้วบันทึกผลเหมือนกันทุกคน`)}
      </p>
    );
  }
  return (
    <>
      <p className="mb-3 max-w-[90ch] text-sm text-kram-soft">
        {keepWords(
          `จำนวน อสม. ${WHO}แล้วบันทึกผลเหมือนกันทุกคน เรียงจากหน่วยบริการที่มีมากที่สุด ตัวเลขท้ายแถบคือจำนวน อสม. ของหน่วยบริการนั้น${WHO}${others > 0 ? ` หน่วยบริการอีก ${formatCount(others)} แห่งไม่มี อสม. กลุ่มนี้` : ''}`,
        )}
      </p>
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
  const hasUnits = units.filter((unit) => unit.unitCode !== '').length > 1;
  return (
    <section aria-labelledby="elderly-records-heading">
      <h2 id="elderly-records-heading" className="text-xl font-semibold lg:text-2xl">
        {keepWords('ผลที่ อสม. แต่ละคนบันทึกกระจายตัวอย่างไร')}
      </h2>
      <p className="mt-1 max-w-[90ch]">{keepWords(describeRecords(screeners))}</p>
      {screeners.compared > 0 && (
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
            <SpreadView riskShares={riskShares} />
          )}
        </div>
      )}
    </section>
  );
}
