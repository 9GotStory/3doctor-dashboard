import { useMemo, useState, type ReactNode } from 'react';
import type { CarbSummaryResponse, DashboardUnitOption } from '@/types/api';
import { formatCount, joinThaiList, keepWords, NO_DATA_LABEL } from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { CareNotice } from '@/features/report/care-notice';
import { StageBars, StageLegend } from '@/features/report/stage-bars';
import { ChoiceButtons, UnitStageMix } from '@/features/report/unit-picking';
import { UNKNOWN_VILLAGE } from '@/features/report/villages';
import { useUnitPick } from '@/features/report/use-unit-pick';
import { isCountUnstated } from '../progress';
import { getStageSteps } from '../ramp';
import {
  buildUnitPoints,
  buildUnits,
  countEmptyVillages,
  describeUnits,
  describeVillages,
  groupByVillage,
  listNames,
  sortByNotStarted,
  type CarbUnit,
} from '../units';
import { ReachBars } from './reach-bars';

function UnitCard({
  unit,
  budgetYear,
  isRunning,
}: {
  unit: CarbUnit;
  budgetYear: string;
  isRunning: boolean;
}) {
  const yet = isRunning ? 'ยัง' : '';
  const emptyVillages = countEmptyVillages(unit);
  const facts: Array<[string | null, string]> = [
    [`${formatCount(unit.stages.notStarted)} คน`, `อสม. ที่${yet}ไม่ได้เริ่มนับคาร์บ`],
    [`${formatCount(unit.stages.selfOnly)} คน`, `อสม. ที่นับคาร์บของตนเองแล้ว แต่${yet}ไม่ได้นับให้ประชาชน`],
    [
      isCountUnstated(unit) ? null : `${formatCount(unit.citizensCounted)} คน`,
      !isCountUnstated(unit) && unit.unstated > 0
        ? `ประชาชนที่ได้รับการนับคาร์บ ไม่รวมผลงานของ อสม. ${formatCount(unit.unstated)} คนที่ไม่ได้ระบุจำนวน`
        : 'ประชาชนที่ได้รับการนับคาร์บ',
    ],
    [
      emptyVillages === null ? null : `${formatCount(emptyVillages)} แห่ง`,
      `หมู่บ้านที่${yet}ไม่มี อสม. คนใดนับคาร์บให้ประชาชน`,
    ],
  ];
  return (
    <>
      <h3 className="text-lg font-semibold">{unit.name}</h3>
      <p className="text-[15px] text-kram-soft">
        {keepWords(
          [
            ...(unit.tambons.length > 0 ? [`ตำบล${joinThaiList(unit.tambons)}`] : []),
            `มี อสม. ${formatCount(unit.total)} คน`,
            ...(unit.villages.length > 0 ? [`และหมู่บ้าน ${unit.villages.length} แห่ง`] : []),
          ].join(' '),
        )}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3">
        {facts.map(([value, label]) => (
          <div key={label} className="flex flex-col-reverse justify-end">
            <dt className="text-sm leading-snug text-kram-soft">{keepWords(label)}</dt>
            <dd className="text-[22px] font-semibold leading-tight">{value ?? NO_DATA_LABEL}</dd>
          </div>
        ))}
      </dl>
      <h4 className="mt-5 text-[15px] font-semibold">ประเด็นที่ควรหารือกับหน่วยบริการนี้</h4>
      <ul className="mt-1.5 list-disc space-y-1.5 pl-[18px] text-[15px] marker:text-kram-fill">
        {buildUnitPoints(unit, budgetYear, isRunning).map((point) => (
          <li key={point}>{keepWords(point)}</li>
        ))}
      </ul>
    </>
  );
}

/** The อสม. of the picked unit by village, as far as the registry knows them. */
function UnitVillages({
  unit,
  isRunning,
  careNotice,
}: {
  unit: CarbUnit;
  isRunning: boolean;
  careNotice: ReactNode;
}) {
  const { groups, withoutVolunteers } = useMemo(() => groupByVillage(unit), [unit]);
  const steps = getStageSteps(isRunning);
  const isMatched = groups.some((group) => group.code !== UNKNOWN_VILLAGE);
  return (
    <div className="border-t border-kram-rule px-3 py-4 sm:px-5">
      <h3 className="text-[17px] font-semibold">{unit.name} จำแนกตามหมู่บ้าน</h3>
      {!unit.care ? (
        careNotice
      ) : !isMatched ? (
        <CareNotice problem="unmatched" />
      ) : (
        <>
          <p className="mt-1 max-w-[90ch] text-[15px]">
            {keepWords(describeVillages(unit, isRunning))}
          </p>
          <p className="mb-3 max-w-[90ch] text-sm text-kram-soft">
            นับ อสม. ในหมู่บ้านที่ผู้ที่อยู่ในความดูแลส่วนใหญ่อาศัยอยู่ แถบแสดงจำนวน อสม. ในแต่ละขั้น (คน)
          </p>
          <StageLegend steps={steps} />
          <StageBars
            groups={groups}
            groupHeading="หมู่บ้าน"
            steps={steps}
            mode="count"
            rowHeight={40}
          />
          {withoutVolunteers.length > 0 && (
            <p className="mt-1 max-w-[90ch] text-sm text-kram-soft">
              หมู่บ้านที่จับคู่กับ อสม. ในรายงานนี้ไม่ได้ {listNames(withoutVolunteers)}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** Which service unit, and which of its villages, to follow up. */
export function UnitSection({
  summaryUnits,
  citizensCounted,
  unitOptions,
  tambons,
  year,
  budgetYear,
  careNotice,
}: {
  summaryUnits: CarbSummaryResponse['units'];
  /** In the whole area on view. */
  citizensCounted: number;
  /** For the tambons of a unit. */
  unitOptions: readonly DashboardUnitOption[];
  /** The tambon filter; empty = all. */
  tambons: readonly string[];
  year: FiscalYearProgress;
  budgetYear: string;
  /** Stands in for the villages and the population when the registry has none for this area. */
  careNotice: ReactNode;
}) {
  const { isRunning } = year;
  const [view, setView] = useState<'stages' | 'reach'>('stages');
  const { units, withoutUnit, withoutVolunteers } = useMemo(
    () => buildUnits(summaryUnits, unitOptions, tambons),
    [summaryUnits, unitOptions, tambons],
  );
  const byNotStarted = useMemo(() => sortByNotStarted(units), [units]);
  const { unit, select, cardRef } = useUnitPick(units, byNotStarted[0]);

  const notes = [
    ...(withoutUnit > 0
      ? [`มี อสม. ${formatCount(withoutUnit)} คนที่ยังระบุหน่วยบริการไม่ได้ จึงไม่อยู่ในส่วนนี้`]
      : []),
    ...(withoutVolunteers.length > 0
      ? [
          `ไม่พบ อสม. ของ ${joinThaiList(withoutVolunteers)} ในรายงานของปีงบประมาณ ${budgetYear} จึงไม่อยู่ในส่วนนี้`,
        ]
      : []),
  ].map((note) => (
    <p key={note} className="mt-3 text-sm text-kram-soft">
      {keepWords(note)}
    </p>
  ));
  if (!unit) return notes.length > 0 ? <div>{notes}</div> : null;

  const card = <UnitCard unit={unit} budgetYear={budgetYear} isRunning={isRunning} />;
  const villages = <UnitVillages unit={unit} isRunning={isRunning} careNotice={careNotice} />;

  if (units.length === 1) {
    return (
      <section aria-labelledby="carb-units-heading" tabIndex={-1} className="outline-none">
        <h2 id="carb-units-heading" className="text-xl font-semibold lg:text-2xl">
          {isRunning ? 'ควรติดตามหน่วยบริการนี้ในเรื่องใดและหมู่บ้านใด' : 'ผลงานของหน่วยบริการนี้เป็นอย่างไร'}
        </h2>
        <div className="mt-4 rounded-xl border border-kram-rule bg-white">
          <div className="px-4 py-5 sm:px-6">{card}</div>
          {villages}
        </div>
        {notes}
      </section>
    );
  }

  return (
    <section aria-labelledby="carb-units-heading" tabIndex={-1} className="outline-none">
      <h2 id="carb-units-heading" className="text-xl font-semibold lg:text-2xl">
        {isRunning ? 'ควรติดตามหน่วยบริการและหมู่บ้านใด' : 'ผลงานของแต่ละหน่วยบริการเป็นอย่างไร'}
      </h2>
      <p className="mt-1 max-w-[90ch]">
        {keepWords(describeUnits(units, citizensCounted, isRunning))}
      </p>
      <p className="text-[15px] text-kram-soft">กดที่ชื่อหน่วยบริการเพื่อดูประเด็นที่ควรหารือ</p>
      <div className="mt-3">
        <ChoiceButtons
          label="มุมมอง"
          options={[
            ['stages', 'อสม. อยู่ในขั้นใด'],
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
                note={keepWords(
                  'แต่ละแถบแทน อสม. ทั้งหมดของหน่วยบริการหนึ่งแห่ง สีที่เข้มขึ้นหมายถึงทำงานคืบหน้าไปมากขึ้น เรียงจากหน่วยบริการที่มีสัดส่วน อสม. ที่ไม่ได้เริ่มนับคาร์บมากที่สุด',
                )}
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
      {notes}
    </section>
  );
}
