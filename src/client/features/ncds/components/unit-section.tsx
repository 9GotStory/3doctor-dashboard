import { lazy, useCallback, useMemo, useRef, useState } from 'react';
import { NCDS_STAGES } from '@shared/index';
import { useIsMobile } from '@/hooks/use-media-query';
import { formatCount, joinThaiList, keepWords } from '@/features/overview/format';
import { getStageText } from '../progress';
import {
  buildUnitPoints,
  describeUnits,
  sortByNotStarted,
  sortByProgress,
  STAGE_COLORS,
  UNIT_AXIS_HEIGHT,
  type UnitProgress,
} from '../units';
import { LazyChart } from './lazy-chart';
import { UnitHeatmap } from './unit-heatmap';
import type { UnitChartMode } from './unit-stage-chart';

const UnitStageChart = lazy(() =>
  import('./unit-stage-chart').then((m) => ({ default: m.UnitStageChart })),
);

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

/** The stage chart in figures, for screen readers. */
function StageTable({ units, isRunning }: { units: readonly UnitProgress[]; isRunning: boolean }) {
  return (
    <div className="sr-only">
      <table>
        <caption>จำนวน อสม. ในแต่ละขั้นของงาน จำแนกตามหน่วยบริการ (คน)</caption>
        <thead>
          <tr>
            <th scope="col">หน่วยบริการ</th>
            {NCDS_STAGES.map((stage) => (
              <th key={stage} scope="col">
                {getStageText(isRunning)[stage].short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {units.map((unit) => (
            <tr key={unit.code}>
              <th scope="row">{unit.name}</th>
              {NCDS_STAGES.map((stage) => (
                <td key={stage}>{formatCount(unit.stages[stage])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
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
  const [mode, setMode] = useState<UnitChartMode>('percent');
  // A long name takes two lines on a phone
  const rowHeight = useIsMobile() ? 40 : 32;
  const height = units.length * rowHeight + UNIT_AXIS_HEIGHT;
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
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-kram-soft">
        {NCDS_STAGES.map((stage, i) => (
          <li key={stage} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-3 rounded-sm"
              style={{ background: STAGE_COLORS[i] }}
            />
            {keepWords(getStageText(isRunning)[stage].short)}
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-[128px_minmax(0,1fr)] sm:grid-cols-[178px_minmax(0,1fr)]">
        <ul>
          {units.map((unit) => (
            <li key={unit.code} style={{ height: rowHeight }}>
              <button
                type="button"
                aria-pressed={unit.code === selected}
                onClick={() => onSelect(unit.code)}
                className={`size-full rounded-l-md px-1.5 text-left text-sm leading-tight sm:text-[15px] ${
                  unit.code === selected ? 'bg-kram-wash font-semibold' : 'hover:bg-kram-wash'
                } focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-kram-fill`}
              >
                {unit.name}
              </button>
            </li>
          ))}
        </ul>
        <div className="relative min-w-0">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 rounded-r-md bg-kram-wash"
            style={{
              height: rowHeight,
              top: units.findIndex((unit) => unit.code === selected) * rowHeight,
            }}
          />
          <div className="relative">
            <LazyChart height={height}>
              <div aria-hidden="true">
                <UnitStageChart
                  units={units}
                  mode={mode}
                  rowHeight={rowHeight}
                  isRunning={isRunning}
                  onSelect={onSelect}
                />
              </div>
            </LazyChart>
          </div>
        </div>
      </div>
      <StageTable units={units} isRunning={isRunning} />
    </>
  );
}

function UnitCard({
  unit,
  units,
  isRunning,
  onShowList,
}: {
  unit: UnitProgress;
  units: readonly UnitProgress[];
  isRunning: boolean;
  onShowList: () => void;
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
      <button
        type="button"
        onClick={onShowList}
        className={`mt-4 min-h-11 w-full rounded-lg bg-kram-fill px-4 font-semibold text-white hover:bg-kram ${FOCUS_RING}`}
      >
        ดูรายชื่อ อสม. ของหน่วยบริการนี้
      </button>
    </>
  );
}

export function UnitSection({
  units,
  withoutUnit,
  isRunning,
  onShowList,
}: {
  units: readonly UnitProgress[];
  withoutUnit: number;
  isRunning: boolean;
  onShowList: (unitCode: string) => void;
}) {
  const [view, setView] = useState<'stages' | 'items'>('stages');
  const [picked, setPicked] = useState<string | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const byNotStarted = useMemo(() => sortByNotStarted(units), [units]);
  const byProgress = useMemo(() => sortByProgress(units), [units]);
  const select = useCallback((code: string) => {
    setPicked(code);
    // On a phone the card is below the chart; elsewhere it is in view already and nothing moves
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cardRef.current?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }, []);
  // The picked unit may leave with another area or year
  const unit = units.find((u) => u.code === picked) ?? byNotStarted[0];

  const note =
    withoutUnit > 0 ? (
      <p className="mt-3 text-sm text-kram-soft">
        มี อสม. {formatCount(withoutUnit)} คนที่ยังระบุหน่วยบริการไม่ได้ จึงไม่อยู่ในส่วนนี้
      </p>
    ) : null;
  if (!unit) return note;

  const card = (
    <UnitCard
      unit={unit}
      units={units}
      isRunning={isRunning}
      onShowList={() => onShowList(unit.code)}
    />
  );

  if (units.length === 1) {
    return (
      <section aria-labelledby="ncds-units-heading">
        <h2 id="ncds-units-heading" className="text-xl font-semibold lg:text-2xl">
          {isRunning ? 'ควรติดตามหน่วยบริการนี้ในเรื่องใด' : 'ผลงานของหน่วยบริการนี้เป็นอย่างไร'}
        </h2>
        <div className="mt-4 rounded-xl border border-kram-rule bg-white px-4 py-5 sm:px-6">
          {card}
        </div>
        {note}
      </section>
    );
  }

  return (
    <section aria-labelledby="ncds-units-heading">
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
      <div className="mt-3 rounded-xl border border-kram-rule bg-white lg:grid lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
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
      {note}
    </section>
  );
}
