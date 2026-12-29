import { useMemo, useState, type ReactNode } from 'react';
import { getUnitOnView, type AreaChoice } from '@/lib/unit-on-view';
import type { CarbSummaryResponse } from '@/types/api';
import { formatCount, joinThaiList, keepWords, NO_DATA_LABEL } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { StageBars, StageLegend } from '@/features/report/stage-bars';
import { ChoiceButtons, UnitStageMix } from '@/features/report/unit-picking';
import { UNKNOWN_VILLAGE } from '@/features/report/villages';
import { useUnitPick } from '@/features/report/use-unit-pick';
import { isCountUnstated } from '../progress';
import { getStageSteps } from '../ramp';
import {
  buildUnits,
  countEmptyVillages,
  groupByVillage,
  sortByNotStarted,
  type CarbUnit,
} from '../units';
import { ReachBars } from './reach-bars';

function UnitCard({ unit, isRunning }: { unit: CarbUnit; isRunning: boolean }) {
  const emptyVillages = countEmptyVillages(unit);
  const facts: Array<[string, string]> = [
    [`${formatCount(unit.stages.notStarted)} คน`, isRunning ? 'อสม. ที่ยังไม่เริ่ม' : 'อสม. ที่ไม่ได้เริ่ม'],
    [`${formatCount(unit.stages.selfOnly)} คน`, 'อสม. ที่นับเฉพาะของตนเอง'],
    [
      isCountUnstated(unit) ? NO_DATA_LABEL : `${formatCount(unit.citizensCounted)} คน`,
      !isCountUnstated(unit) && unit.unstated > 0
        ? `ประชาชนที่ได้รับการนับ ไม่รวมผลงานของ อสม. ${formatCount(unit.unstated)} คนที่ไม่ได้ระบุจำนวน`
        : 'ประชาชนที่ได้รับการนับ',
    ],
    ...(emptyVillages === null
      ? []
      : [
          [
            `${formatCount(emptyVillages)} แห่ง`,
            `หมู่บ้านที่${isRunning ? 'ยัง' : ''}ไม่มี อสม. นับให้ประชาชน`,
          ] satisfies [string, string],
        ]),
  ];
  return (
    <>
      <h3 className="text-lg font-semibold">{unit.name}</h3>
      <p className="text-[15px] text-kram-soft">
        {keepWords(
          [
            ...(unit.tambons.length > 0 ? [joinThaiList(unit.tambons.map((t) => `ต.${t}`))] : []),
            `อสม. ${formatCount(unit.total)} คน`,
            ...(unit.villages.length > 0 ? [`${unit.villages.length} หมู่บ้าน`] : []),
          ].join(' '),
        )}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3">
        {facts.map(([value, label]) => (
          <div key={label} className="flex flex-col-reverse justify-end">
            <dt className="text-sm leading-snug text-kram-soft">{keepWords(label)}</dt>
            <dd className="text-[22px] font-semibold leading-tight">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/** The อสม. of the picked unit by village; nothing when the registry knows none of them. */
function UnitVillages({ unit, isRunning }: { unit: CarbUnit; isRunning: boolean }) {
  const { groups, withoutVolunteers } = useMemo(() => groupByVillage(unit), [unit]);
  const steps = getStageSteps(isRunning);
  if (!unit.care || !groups.some((group) => group.code !== UNKNOWN_VILLAGE)) return null;
  return (
    <div className="border-t border-kram-rule px-3 py-4 sm:px-5">
      <h3 className="mb-3 text-[17px] font-semibold">
        {keepWords(`จำนวน อสม. รายหมู่บ้านของ ${unit.name}`)}
      </h3>
      <StageLegend steps={steps} />
      <StageBars groups={groups} groupHeading="หมู่บ้าน" steps={steps} mode="count" rowHeight={40} />
      {withoutVolunteers.length > 0 && (
        <p className="mt-1 max-w-[90ch] text-sm text-kram-soft">
          {keepWords(`หมู่บ้านที่ยังจับคู่กับ อสม. ไม่ได้ ได้แก่ ${joinThaiList(withoutVolunteers)}`)}
        </p>
      )}
    </div>
  );
}

/** The work of each service unit, and of the villages of the picked one. */
export function UnitSection({
  summaryUnits,
  area,
  year,
  budgetYear,
  careNotice,
}: {
  summaryUnits: CarbSummaryResponse['units'];
  /** The area that the figures belong to. */
  area: AreaChoice;
  year: FiscalYearProgress;
  budgetYear: string;
  /** Stands in for the population when the registry has none for this area. */
  careNotice: ReactNode;
}) {
  const { isRunning } = year;
  const { unitOptions, tambons } = area;
  const [view, setView] = useState<'stages' | 'reach'>('stages');
  const { units } = useMemo(
    () => buildUnits(summaryUnits, unitOptions, tambons),
    [summaryUnits, unitOptions, tambons],
  );
  const byNotStarted = useMemo(() => sortByNotStarted(units), [units]);
  const { unit, select, cardRef } = useUnitPick(units, byNotStarted[0]);
  if (!unit) return null;

  const card = <UnitCard unit={unit} isRunning={isRunning} />;
  const villages = <UnitVillages unit={unit} isRunning={isRunning} />;

  const onlyUnitCode = getUnitOnView(
    area,
    units.map((u) => u.code),
  );
  if (unit.code === onlyUnitCode) {
    return (
      <section aria-labelledby="carb-units-heading" tabIndex={-1} className="outline-none">
        <h2 id="carb-units-heading" className="text-xl font-semibold lg:text-2xl">
          ผลงานของหน่วยบริการ
        </h2>
        <div className="mt-4 rounded-xl border border-kram-rule bg-white">
          <div className="px-4 py-5 sm:px-6">{card}</div>
          {villages}
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="carb-units-heading" tabIndex={-1} className="outline-none">
      <h2 id="carb-units-heading" className="text-xl font-semibold lg:text-2xl">
        ผลงานรายหน่วยบริการ
      </h2>
      <div className="mt-3">
        <ChoiceButtons
          label="มุมมอง"
          options={[
            ['stages', 'ความคืบหน้าของ อสม.'],
            ['reach', 'เทียบกับประชากร'],
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      <div className="mt-3 rounded-xl border border-kram-rule bg-white">
        <div className="lg:grid lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <div className="min-w-0 px-3 py-4 sm:px-5">
            {view === 'stages' ? (
              <UnitStageMix
                units={byNotStarted}
                steps={getStageSteps(isRunning)}
                selected={unit.code}
                onSelect={select}
              />
            ) : units.some((u) => (u.care?.population ?? 0) > 0) ? (
              <ReachBars
                units={units}
                year={year}
                budgetYear={budgetYear}
                selected={unit.code}
                onSelect={select}
              />
            ) : (
              careNotice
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
        {villages}
      </div>
    </section>
  );
}
