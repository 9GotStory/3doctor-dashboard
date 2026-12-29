import { useMemo, useState } from 'react';
import { formatCount, joinThaiList, keepWords, NO_DATA_LABEL } from '@/features/overview/format';
import { compareWithCare, groupByVillage, type CareByRecord } from '../care';
import {
  buildUnitPoints,
  getStageSteps,
  sortByNotStarted,
  sortByProgress,
  type UnitProgress,
} from '../units';
import { getStageText } from '../progress';
import { CareComparisons } from './care-comparisons';
import { StageBars, StageLegend } from '@/features/report/stage-bars';
import { ChoiceButtons, UnitStageMix } from '@/features/report/unit-picking';
import { useUnitPick } from '@/features/report/use-unit-pick';
import { UnitHeatmap } from './unit-heatmap';

/** The band under the unit card keeps the columns above it. */
const COLUMNS = 'lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]';

function UnitCard({ unit, isRunning }: { unit: UnitProgress; isRunning: boolean }) {
  const text = getStageText(isRunning);
  const points = buildUnitPoints(unit, isRunning);
  const facts: Array<[number | null, string]> = [
    [unit.stages.notStarted, `อสม. ที่${text.notStarted}`],
    [unit.stages.selfPending, `อสม. ที่คัดกรองประชาชนแล้ว แต่${text.selfPending}`],
    [unit.stages.complete, `อสม. ที่${text.complete}`],
    [
      unit.citizensScreened,
      unit.citizensScreened !== null && unit.withoutHeadCount > 0
        ? `ประชาชนที่ได้รับการคัดกรอง ไม่รวมผลงานของ อสม. ${formatCount(unit.withoutHeadCount)} คนที่ไม่ได้ระบุจำนวน`
        : 'ประชาชนที่ได้รับการคัดกรอง',
    ],
  ];
  return (
    <>
      <h3 className="text-lg font-semibold">{unit.name}</h3>
      <p className="text-[15px] text-kram-soft">
        {keepWords(
          [
            ...(unit.tambons.length > 0 ? [joinThaiList(unit.tambons.map((t) => `ต.${t}`))] : []),
            `อสม. ${formatCount(unit.total)} คน`,
          ].join(' '),
        )}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3">
        {facts.map(([count, label]) => (
          <div key={label} className="flex flex-col-reverse justify-end">
            <dt className="text-sm leading-snug text-kram-soft">{keepWords(label)}</dt>
            <dd className="text-[22px] font-semibold leading-tight">
              {count === null ? NO_DATA_LABEL : `${formatCount(count)} คน`}
            </dd>
          </div>
        ))}
      </dl>
      {points.length > 0 && (
        <>
          <h4 className="mt-5 text-[15px] font-semibold">ประเด็นหารือ</h4>
          <ul className="mt-1.5 list-disc space-y-1.5 pl-[18px] text-[15px] marker:text-kram-fill">
            {points.map((point) => (
              <li key={point}>{keepWords(point)}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/** What ฐานข้อมูล อสม. adds to a unit: its villages and the people in care, if it knows any. */
function UnitCare({
  unit,
  careOf,
  isRunning,
  isOnlyUnit,
}: {
  unit: UnitProgress;
  careOf: CareByRecord | null;
  isRunning: boolean;
  isOnlyUnit: boolean;
}) {
  const comparisons = useMemo(
    () => careOf && compareWithCare(unit.records, careOf, isRunning),
    [unit, careOf, isRunning],
  );
  const villages = useMemo(
    () => (careOf ? groupByVillage(unit.records, careOf) : []),
    [unit, careOf],
  );
  if (!comparisons) return null;
  return (
    <div className={`border-t border-kram-rule ${isOnlyUnit ? '' : `lg:grid ${COLUMNS}`}`}>
      <div className="min-w-0 px-3 py-4 sm:px-5">
        <h3 className="mb-3 text-[17px] font-semibold">
          {keepWords(`จำนวน อสม. รายหมู่บ้านของ ${unit.name}`)}
        </h3>
        <StageLegend steps={getStageSteps(isRunning)} />
        <StageBars
          groups={villages}
          steps={getStageSteps(isRunning)}
          groupHeading="หมู่บ้าน"
          mode="count"
          rowHeight={40}
        />
      </div>
      {!isOnlyUnit && (
        <div className="border-t border-kram-rule px-4 py-4 sm:px-6 lg:border-t-0">
          <h3 className="text-[17px] font-semibold">{unit.name} เทียบกับผู้ที่อยู่ในความดูแล</h3>
          <CareComparisons comparisons={comparisons} />
        </div>
      )}
    </div>
  );
}

export function UnitSection({
  units,
  onlyUnitCode,
  isRunning,
  careOf,
}: {
  careOf: CareByRecord | null;
  units: readonly UnitProgress[];
  /** Of the one unit on view, if there is one. */
  onlyUnitCode: string | undefined;
  isRunning: boolean;
}) {
  const [view, setView] = useState<'stages' | 'items'>('stages');
  const byNotStarted = useMemo(() => sortByNotStarted(units), [units]);
  const byProgress = useMemo(() => sortByProgress(units), [units]);
  const { unit, select, cardRef } = useUnitPick(units, byNotStarted[0]);

  if (!unit) return null;

  const card = <UnitCard unit={unit} isRunning={isRunning} />;
  const care = (isOnlyUnit: boolean) => (
    <UnitCare unit={unit} careOf={careOf} isRunning={isRunning} isOnlyUnit={isOnlyUnit} />
  );

  if (unit.code === onlyUnitCode) {
    return (
      <section aria-labelledby="ncds-units-heading" tabIndex={-1} className="outline-none">
        <h2 id="ncds-units-heading" className="text-xl font-semibold lg:text-2xl">
          ผลงานของหน่วยบริการ
        </h2>
        <div className="mt-4 rounded-xl border border-kram-rule bg-white">
          <div className="px-4 py-5 sm:px-6">{card}</div>
          {care(true)}
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="ncds-units-heading" tabIndex={-1} className="outline-none">
      <h2 id="ncds-units-heading" className="text-xl font-semibold lg:text-2xl">
        ผลงานรายหน่วยบริการ
      </h2>
      <div className="mt-3">
        <ChoiceButtons
          label="มุมมอง"
          options={[
            ['stages', 'ความคืบหน้าของ อสม.'],
            ['items', 'งานทั้ง 6 รายการ'],
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      <div className="mt-3 rounded-xl border border-kram-rule bg-white">
        <div className={`lg:grid ${COLUMNS}`}>
          <div className="min-w-0 px-3 py-4 sm:px-5">
            {view === 'stages' ? (
              <UnitStageMix
                units={byNotStarted}
                steps={getStageSteps(isRunning)}
                selected={unit.code}
                onSelect={select}
              />
            ) : (
              <>
                <p aria-hidden="true" className="mb-3 text-sm text-kram-soft">
                  สัดส่วน อสม. ที่ทำแล้ว (%)
                </p>
                <UnitHeatmap units={byProgress} selected={unit.code} onSelect={select} />
              </>
            )}
          </div>
          <article
            ref={cardRef}
            aria-label={`ข้อมูลของ ${unit.name}`}
            className="scroll-my-4 self-start border-t border-kram-rule px-4 py-5 sm:px-6 lg:sticky lg:top-4 lg:border-t-0"
          >
            {card}
          </article>
        </div>
        {care(false)}
      </div>
    </section>
  );
}
