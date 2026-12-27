import { useMemo, useState, type RefObject } from 'react';
import type { ElderlySummaryResponse } from '@/types/api';
import {
  formatCount,
  formatShare,
  joinThaiList,
  keepWords,
  NO_DATA_LABEL,
} from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { StageBars, StageLegend } from '@/features/report/stage-bars';
import { ChoiceButtons, UnitStageMix } from '@/features/report/unit-picking';
import { UnitTracks } from '@/features/report/unit-tracks';
import { useUnitPick, type UnitPick } from '@/features/report/use-unit-pick';
import { useIsMobile } from '@/hooks/use-media-query';
import { explainRegistry } from '../priority';
import { countPeople, getCoverage, getGroupName, nameWaitingPeople } from '../progress';
import {
  buildUnitPoints,
  buildUnitTracks,
  getFacts,
  getVillageSteps,
  getVolunteerSteps,
  groupVillages,
  groupVolunteers,
  knowsScreenedVillages,
  SCREENED_COLOR,
  sortByCoverage,
  sumWithoutVillage,
  type buildUnits,
  type ElderlySummaryUnit,
  type ElderlyUnit,
  type VillageGroup,
} from '../units';

const FIRST_VILLAGES = 15;
/** A village and its unit take two lines, on a phone up to three. */
const VILLAGE_ROW_HEIGHT = { phone: 62, wide: 48 };

/** The bars hold less than their title says while nobody knows where the screened people live. */
const describeMissing = (
  status: ElderlySummaryResponse['registryStatus'],
  hasScreened: boolean,
  isRunning: boolean,
): string | null =>
  !hasScreened && (status === 'empty' || status === 'failed')
    ? `${explainRegistry(status)} จึงแสดงเฉพาะผู้ที่${getGroupName('waiting', isRunning)}`
    : null;

function UnitTable({
  units,
  budgetYear,
  isRunning,
}: {
  units: readonly ElderlyUnit[];
  budgetYear: string;
  isRunning: boolean;
}) {
  const previousYear = String(Number(budgetYear) - 1);
  return (
    <div className="sr-only">
      <table>
        <caption>ผู้สูงอายุที่ได้รับการคัดกรองเทียบกับผู้สูงอายุทั้งหมดในบัญชี จำแนกตามหน่วยบริการ</caption>
        <thead>
          <tr>
            <th scope="col">หน่วยบริการ</th>
            <th scope="col">คัดกรองแล้ว (คน)</th>
            <th scope="col">{getGroupName('waiting', isRunning)} (คน)</th>
            <th scope="col">สัดส่วนที่คัดกรองแล้ว</th>
            <th scope="col">สัดส่วนเมื่อสิ้นปีงบประมาณ {previousYear}</th>
          </tr>
        </thead>
        <tbody>
          {units.map((unit) => {
            const last = unit.finals.find((final) => final.budgetYear === previousYear);
            return (
              <tr key={unit.code}>
                <th scope="row">{unit.name}</th>
                <td>{formatCount(unit.screened)}</td>
                <td>{formatCount(unit.waiting)}</td>
                <td>{formatShare(getCoverage(unit))}</td>
                <td>{last ? formatShare(getCoverage(last)) : NO_DATA_LABEL}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The village and, under it, the unit that a press opens. */
function VillageName({
  group: { name, unit },
  selected,
  onSelect,
}: {
  group: VillageGroup;
  selected: string;
  onSelect: (code: string) => void;
}) {
  if (!unit) {
    return (
      <span className="flex h-full items-center px-1.5 text-sm leading-tight sm:text-[15px]">
        {name}
      </span>
    );
  }
  const isSelected = unit.code === selected;
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={() => onSelect(unit.code)}
      className={`size-full rounded-l-md px-1.5 text-left text-sm leading-tight ${
        isSelected ? 'bg-kram-wash font-semibold' : 'hover:bg-kram-wash'
      } focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-kram-fill`}
    >
      <span className="line-clamp-3 sm:line-clamp-none">
        <span className="block sm:truncate sm:text-[15px]">{name}</span>
        <span className="block font-normal text-kram-soft sm:truncate">{unit.name}</span>
      </span>
    </button>
  );
}

/** All villages on view in one ranking. */
function VillageRanking({
  units,
  summaryUnits,
  isRunning,
  hasScreened,
  registryStatus,
  selected,
  onSelect,
}: {
  units: readonly ElderlyUnit[];
  summaryUnits: readonly ElderlySummaryUnit[];
  isRunning: boolean;
  hasScreened: boolean;
  registryStatus: ElderlySummaryResponse['registryStatus'];
  selected: string;
  onSelect: (code: string) => void;
}) {
  const [showsAll, setShowsAll] = useState(false);
  const missing = describeMissing(registryStatus, hasScreened, isRunning);
  const isMobile = useIsMobile();
  const { villages, unknown } = useMemo(
    () => groupVillages(units, sumWithoutVillage(summaryUnits), { isRunning, hasScreened }),
    [units, summaryUnits, isRunning, hasScreened],
  );
  const steps = useMemo(() => getVillageSteps(isRunning, hasScreened), [isRunning, hasScreened]);
  const groups = useMemo(
    () => [
      ...(showsAll ? villages : villages.slice(0, FIRST_VILLAGES)),
      ...(unknown ? [unknown] : []),
    ],
    [villages, unknown, showsAll],
  );
  const waits = nameWaitingPeople(isRunning);
  const unitOf = (code: string) => groups.find((group) => group.code === code)?.unit;
  return (
    <>
      {missing && <p className="mb-3 text-sm text-kram-soft">{keepWords(missing)}</p>}
      <StageLegend steps={steps} />
      <StageBars
        groups={groups}
        people="ผู้สูงอายุ"
        caption={`จำนวน${waits}และผู้ที่คัดกรองแล้ว`}
        groupHeading="หมู่บ้าน"
        steps={steps}
        mode="count"
        rowHeight={isMobile ? VILLAGE_ROW_HEIGHT.phone : VILLAGE_ROW_HEIGHT.wide}
        wideNames
        selected={groups.filter((g) => g.unit?.code === selected).map((g) => g.code)}
        onSelect={(code) => {
          const unit = unitOf(code);
          if (unit) onSelect(unit.code);
        }}
        renderName={(group) => (
          <VillageName group={group as VillageGroup} selected={selected} onSelect={onSelect} />
        )}
      />
      {villages.length > FIRST_VILLAGES && (
        <div className="mt-2 border-t border-kram-rule pt-3">
          <button
            type="button"
            aria-expanded={showsAll}
            onClick={() => setShowsAll(!showsAll)}
            className="min-h-10 rounded-lg border border-kram-control bg-white px-4 text-[15px] hover:border-kram-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
          >
            {showsAll
              ? `แสดง ${FIRST_VILLAGES} แห่งแรก`
              : `แสดงทั้ง ${formatCount(villages.length)} หมู่บ้าน`}
          </button>
        </div>
      )}
    </>
  );
}

function UnitCard({
  unit,
  isRunning,
  topDimension,
  isWide,
  onOpenList,
}: {
  unit: ElderlyUnit;
  isRunning: boolean;
  /** One more talking point, which loads after the page. */
  topDimension: string | null;
  /** Alone on the page instead of beside the chart. */
  isWide: boolean;
  onOpenList: () => void;
}) {
  const points = [...buildUnitPoints(unit, isRunning), ...(topDimension ? [topDimension] : [])];
  return (
    <>
      <h3 className="text-lg font-semibold">{unit.name}</h3>
      <p className="text-[15px] text-kram-soft">
        {keepWords(
          [
            ...(unit.tambons.length > 0 ? [joinThaiList(unit.tambons.map((t) => `ต.${t}`))] : []),
            `ผู้สูงอายุ ${formatCount(countPeople(unit))} คน`,
          ].join(' '),
        )}
      </p>
      <dl className={`mt-3 grid grid-cols-2 gap-x-5 gap-y-3 ${isWide ? 'lg:grid-cols-4' : ''}`}>
        {getFacts(unit, isRunning).map(([value, label]) => (
          <div key={label} className="flex flex-col-reverse justify-end">
            <dt className="text-sm leading-snug text-kram-soft">{keepWords(label)}</dt>
            <dd className="text-[22px] font-semibold leading-tight">
              {value === null ? NO_DATA_LABEL : `${formatCount(value)} คน`}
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
      {unit.waiting > 0 && (
        <button
          type="button"
          onClick={onOpenList}
          className="mt-5 min-h-10 w-full rounded-lg sm:w-auto sm:px-6 bg-kram-fill px-4 py-2 text-[15px] font-semibold text-white hover:bg-kram focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
        >
          {keepWords(`ดูรายชื่อ${nameWaitingPeople(isRunning)}`)}
        </button>
      )}
    </>
  );
}

function UnitVillages({
  unit,
  isRunning,
  hasScreened,
  registryStatus,
}: {
  unit: ElderlyUnit;
  isRunning: boolean;
  hasScreened: boolean;
  registryStatus: ElderlySummaryResponse['registryStatus'];
}) {
  const missing = describeMissing(registryStatus, hasScreened, isRunning);
  const groups = useMemo(() => {
    const { villages, unknown } = groupVillages([unit], unit.withoutVillage, {
      isRunning,
      hasScreened,
    });
    return unknown ? [...villages, unknown] : villages;
  }, [unit, isRunning, hasScreened]);
  const steps = useMemo(() => getVillageSteps(isRunning, hasScreened), [isRunning, hasScreened]);
  return (
    <div className="border-t border-kram-rule px-3 py-4 sm:px-5">
      <h3 className="mb-3 text-[17px] font-semibold">
        {keepWords(`ผู้สูงอายุรายหมู่บ้านของ ${unit.name}`)}
      </h3>
      {missing && <p className="mb-3 text-sm text-kram-soft">{keepWords(missing)}</p>}
      {groups.length > 0 && (
        <>
          <StageLegend steps={steps} />
          <StageBars
            groups={groups}
            people="ผู้สูงอายุ"
            caption={`จำนวนผู้สูงอายุของ ${unit.name}`}
            groupHeading="หมู่บ้าน"
            steps={steps}
            mode="count"
            rowHeight={40}
          />
        </>
      )}
    </div>
  );
}

export type BacklogView = 'coverage' | 'volunteers' | 'villages';

/** Which service unit, which of its อสม. and which village hold the backlog. */
export function UnitSection({
  units: { units },
  summaryUnits,
  registryStatus,
  year,
  budgetYear,
  topDimensions,
  view,
  onViewChange,
  pick,
  onOpenList,
}: {
  units: ReturnType<typeof buildUnits>;
  summaryUnits: readonly ElderlySummaryUnit[];
  registryStatus: ElderlySummaryResponse['registryStatus'];
  year: FiscalYearProgress;
  budgetYear: string;
  /** By unit code. */
  topDimensions: ReadonlyMap<string, string | null>;
  view: BacklogView;
  onViewChange: (view: BacklogView) => void;
  /** The unit whose card is open, kept in the URL. */
  pick: UnitPick;
  onOpenList: (unitCode: string) => void;
}) {
  const { isRunning } = year;
  const byCoverage = useMemo(() => sortByCoverage(units), [units]);
  const tracks = useMemo(
    () => buildUnitTracks(byCoverage, budgetYear, isRunning),
    [byCoverage, budgetYear, isRunning],
  );
  const volunteers = useMemo(() => groupVolunteers(units), [units]);
  const { unit, select, cardRef } = useUnitPick(units, byCoverage[0], pick);
  if (!unit) return null;

  const hasScreened = knowsScreenedVillages(summaryUnits, registryStatus);
  const card = (
    <UnitCard
      unit={unit}
      isRunning={isRunning}
      topDimension={topDimensions.get(unit.code) ?? null}
      isWide={units.length === 1}
      onOpenList={() => onOpenList(unit.code)}
    />
  );
  const villages = (
    <UnitVillages
      unit={unit}
      isRunning={isRunning}
      hasScreened={hasScreened}
      registryStatus={registryStatus}
    />
  );

  if (units.length === 1) {
    return (
      <section aria-labelledby="elderly-units-heading">
        <h2 id="elderly-units-heading" className="text-xl font-semibold lg:text-2xl">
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
    <section aria-labelledby="elderly-units-heading">
      <h2 id="elderly-units-heading" className="text-xl font-semibold lg:text-2xl">
        ผลงานรายหน่วยบริการ
      </h2>
      <div className="mt-3">
        <ChoiceButtons<BacklogView>
          label="มุมมอง"
          options={[
            ['coverage', 'สัดส่วนที่คัดกรองแล้ว'],
            ['volunteers', 'ความคืบหน้าของ อสม.'],
            ['villages', 'รายหมู่บ้าน'],
          ]}
          value={view}
          onChange={onViewChange}
        />
      </div>
      <div className="mt-3 rounded-xl border border-kram-rule bg-white">
        <div className="lg:grid lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <div className="min-w-0 px-3 py-4 sm:px-5">
            {view === 'coverage' && (
              <>
                <UnitTracks
                  units={tracks}
                  done="คัดกรองแล้ว"
                  fill={SCREENED_COLOR}
                  year={year}
                  previousYear={String(Number(budgetYear) - 1)}
                  selected={unit.code}
                  onSelect={select}
                />
                <UnitTable units={byCoverage} budgetYear={budgetYear} isRunning={isRunning} />
              </>
            )}
            {view === 'volunteers' && (
              <UnitStageMix
                units={volunteers}
                steps={getVolunteerSteps(isRunning)}
                selected={unit.code}
                onSelect={select}
              />
            )}
            {view === 'villages' && (
              <VillageRanking
                units={units}
                summaryUnits={summaryUnits}
                isRunning={isRunning}
                hasScreened={hasScreened}
                registryStatus={registryStatus}
                selected={unit.code}
                onSelect={select}
              />
            )}
          </div>
          <article
            ref={cardRef as RefObject<HTMLElement>}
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
