import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useIsMobile } from '@/hooks/use-media-query';
import { formatCount, joinThaiList, keepWords } from '@/features/overview/format';
import { compareWithCare, describeVillages, groupByVillage, type CareByRecord } from '../care';
import {
  buildUnitPoints,
  describeUnits,
  sortByNotStarted,
  sortByProgress,
  type UnitProgress,
} from '../units';
import { CareComparisons } from './care-comparisons';
import { CareNotice } from '@/features/report/care-notice';
import { StageBars, StageLegend } from './stage-bars';
import { UnitHeatmap } from './unit-heatmap';
import type { StageBarsMode } from './stage-bars-chart';

/** The band under the unit card keeps the columns above it. */
const COLUMNS = 'lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]';
const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill';

function Switch<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          className={`min-h-10 rounded-full border px-3.5 text-[15px] ${
            key === value
              ? 'border-kram-fill bg-kram-fill text-white'
              : 'border-kram-control bg-white hover:border-kram-fill'
          } ${FOCUS_RING}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function StageMix({
  units,
  selected,
  isRunning,
  onSelect,
}: {
  isRunning: boolean;
  units: readonly UnitProgress[];
  selected: string;
  onSelect: (code: string) => void;
}) {
  const [mode, setMode] = useState<StageBarsMode>('percent');
  // A long name takes two lines on a phone
  const rowHeight = useIsMobile() ? 40 : 32;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <p className="max-w-[60ch] flex-1 basis-72 text-sm text-kram-soft">
          แต่ละแถบแทน อสม. ทั้งหมดของหน่วยบริการหนึ่งแห่ง สีที่เข้มขึ้นหมายถึงทำงานคืบหน้าไปมากขึ้น
          เรียงจากหน่วยบริการที่มีสัดส่วน อสม. ที่ไม่ได้เริ่มงานมากที่สุด
        </p>
        <Switch
          label="หน่วยของกราฟ"
          options={[
            ['percent', 'ร้อยละ'],
            ['count', 'จำนวนคน'],
          ]}
          value={mode}
          onChange={setMode}
        />
      </div>
      <StageLegend isRunning={isRunning} />
      <StageBars
        groups={units}
        groupHeading="หน่วยบริการ"
        mode={mode}
        rowHeight={rowHeight}
        isRunning={isRunning}
        selected={selected}
        onSelect={onSelect}
        renderName={({ code, name }) => (
          <button
            type="button"
            aria-pressed={code === selected}
            onClick={() => onSelect(code)}
            className={`size-full rounded-l-md px-1.5 text-left text-sm leading-tight sm:text-[15px] ${
              code === selected ? 'bg-kram-wash font-semibold' : 'hover:bg-kram-wash'
            } focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-kram-fill`}
          >
            {name}
          </button>
        )}
      />
    </>
  );
}

function UnitCard({
  unit,
  units,
  isRunning,
}: {
  unit: UnitProgress;
  units: readonly UnitProgress[];
  isRunning: boolean;
}) {
  const yet = isRunning ? 'ยัง' : '';
  const facts: Array<[number | null, string]> = [
    [unit.stages.notStarted, `อสม. ที่${yet}ไม่ได้เริ่มงานรายการใดเลย`],
    [unit.stages.selfPending, `อสม. ที่คัดกรองประชาชนแล้ว แต่${yet}ไม่ได้คัดกรองตนเอง`],
    [unit.stages.complete, 'อสม. ที่ทำครบทั้ง 6 รายการแล้ว'],
    [
      unit.citizensScreened,
      unit.citizensScreened !== null && unit.withoutHeadCount > 0
        ? `ประชาชนที่ได้รับการคัดกรองแล้ว ไม่รวมผลงานของ อสม. ${formatCount(unit.withoutHeadCount)} คนที่ไม่ได้ระบุจำนวน`
        : 'ประชาชนที่ได้รับการคัดกรองแล้ว',
    ],
  ];
  return (
    <>
      <h3 className="text-lg font-semibold">{unit.name}</h3>
      <p className="text-[15px] text-kram-soft">
        {unit.tambons.length > 0 && `ตำบล${joinThaiList(unit.tambons)} `}
        มี อสม. {formatCount(unit.total)} คน
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3">
        {facts.map(([count, label]) => (
          <div key={label} className="flex flex-col-reverse justify-end">
            <dt className="text-sm leading-snug text-kram-soft">{keepWords(label)}</dt>
            <dd className="text-[22px] font-semibold leading-tight">
              {count === null ? 'ไม่มีข้อมูล' : `${formatCount(count)} คน`}
            </dd>
          </div>
        ))}
      </dl>
      <h4 className="mt-5 text-[15px] font-semibold">ประเด็นที่ควรหารือกับหน่วยบริการนี้</h4>
      <ul className="mt-1.5 list-disc space-y-1.5 pl-[18px] text-[15px] marker:text-kram-fill">
        {buildUnitPoints(unit, units, isRunning).map((point) => (
          <li key={point}>{keepWords(point)}</li>
        ))}
      </ul>
    </>
  );
}

/** What ฐานข้อมูล อสม. adds to a unit: its villages and the people in care. */
function UnitCare({
  unit,
  careOf,
  careNotice,
  isRunning,
  isOnlyUnit,
}: {
  unit: UnitProgress;
  careOf: CareByRecord | null;
  careNotice: ReactNode;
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
  if (!careOf || !comparisons) {
    return (
      <div className="border-t border-kram-rule px-3 py-4 sm:px-5">
        <h3 className="text-[17px] font-semibold">{unit.name} จำแนกตามหมู่บ้าน</h3>
        {careOf ? <CareNotice problem="unmatched" /> : careNotice}
      </div>
    );
  }
  return (
    <div className={`border-t border-kram-rule ${isOnlyUnit ? '' : `lg:grid ${COLUMNS}`}`}>
      <div className="min-w-0 px-3 py-4 sm:px-5">
        <h3 className="text-[17px] font-semibold">{unit.name} จำแนกตามหมู่บ้าน</h3>
        <p className="mt-1 text-[15px]">{describeVillages(villages, isRunning)}</p>
        <p className="mb-3 text-sm text-kram-soft">
          นับ อสม. ในหมู่บ้านที่ผู้ที่อยู่ในความดูแลส่วนใหญ่อาศัยอยู่ แถบแสดงจำนวน อสม. ในแต่ละขั้น (คน)
        </p>
        <StageLegend isRunning={isRunning} />
        <StageBars
          groups={villages}
          groupHeading="หมู่บ้าน"
          mode="count"
          rowHeight={40}
          isRunning={isRunning}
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
  withoutUnit,
  isRunning,
  careOf,
  careNotice,
}: {
  careOf: CareByRecord | null;
  careNotice: ReactNode;
  units: readonly UnitProgress[];
  withoutUnit: number;
  isRunning: boolean;
}) {
  const [view, setView] = useState<'stages' | 'items'>('stages');
  const [picked, setPicked] = useState<string | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const byNotStarted = useMemo(() => sortByNotStarted(units), [units]);
  const byProgress = useMemo(() => sortByProgress(units), [units]);
  // The picked unit may leave with another area or year
  const unit = units.find((u) => u.code === picked) ?? byNotStarted[0];

  function select(code: string) {
    setPicked(code);
    // On a phone the card is below the chart; elsewhere it is in view already and nothing moves
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cardRef.current?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }

  const note =
    withoutUnit > 0 ? (
      <p className="mt-3 text-sm text-kram-soft">
        มี อสม. {formatCount(withoutUnit)} คนที่ยังระบุหน่วยบริการไม่ได้ จึงไม่อยู่ในส่วนนี้
      </p>
    ) : null;
  if (!unit) return note;

  const card = <UnitCard unit={unit} units={units} isRunning={isRunning} />;
  const care = (isOnlyUnit: boolean) => (
    <UnitCare
      unit={unit}
      careOf={careOf}
      careNotice={careNotice}
      isRunning={isRunning}
      isOnlyUnit={isOnlyUnit}
    />
  );

  if (units.length === 1) {
    return (
      <section aria-labelledby="ncds-units-heading" tabIndex={-1} className="outline-none">
        <h2 id="ncds-units-heading" className="text-xl font-semibold lg:text-2xl">
          {isRunning ? 'ควรติดตามหน่วยบริการนี้ในเรื่องใด' : 'ผลงานของหน่วยบริการนี้เป็นอย่างไร'}
        </h2>
        <div className="mt-4 rounded-xl border border-kram-rule bg-white">
          <div className="px-4 py-5 sm:px-6">{card}</div>
          {care(true)}
        </div>
        {note}
      </section>
    );
  }

  return (
    <section aria-labelledby="ncds-units-heading" tabIndex={-1} className="outline-none">
      <h2 id="ncds-units-heading" className="text-xl font-semibold lg:text-2xl">
        {isRunning ? 'ควรติดตามหน่วยบริการใดในเรื่องใด' : 'ผลงานของแต่ละหน่วยบริการเป็นอย่างไร'}
      </h2>
      <p className="mt-1 max-w-[90ch]">{describeUnits(units, isRunning)}</p>
      <p className="text-[15px] text-kram-soft">กดที่ชื่อหน่วยบริการเพื่อดูประเด็นที่ควรหารือ</p>
      <div className="mt-3">
        <Switch
          label="มุมมอง"
          options={[
            ['stages', 'อสม. อยู่ในขั้นใด'],
            ['items', 'แยกตาม 6 รายการ'],
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      <div className="mt-3 rounded-xl border border-kram-rule bg-white">
        <div className={`lg:grid ${COLUMNS}`}>
          <div className="min-w-0 px-3 py-4 sm:px-5">
            {view === 'stages' ? (
              <StageMix
                isRunning={isRunning}
                units={byNotStarted}
                selected={unit.code}
                onSelect={select}
              />
            ) : (
              <>
                <p className="mb-3 max-w-[70ch] text-sm text-kram-soft">
                  ตัวเลขในแต่ละช่องคือร้อยละของ อสม. ในหน่วยบริการนั้นที่ทำรายการนั้นแล้ว สีเข้มหมายถึงร้อยละสูง
                  เรียงจากหน่วยบริการที่คืบหน้าน้อยที่สุด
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
      {note}
    </section>
  );
}
