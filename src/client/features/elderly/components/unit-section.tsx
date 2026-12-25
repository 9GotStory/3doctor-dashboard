import { useMemo, useState, type RefObject } from 'react';
import type { ElderlySummaryResponse } from '@/types/api';
import {
  describeShare,
  formatCount,
  joinThaiList,
  keepWords,
  NO_DATA_LABEL,
} from '@/features/overview/format';
import type { FiscalYearProgress } from '@/features/overview/pace';
import { SegmentedBar } from '@/features/report/segmented-bar';
import { StageBars, StageLegend } from '@/features/report/stage-bars';
import { ChoiceButtons, UnitStageMix } from '@/features/report/unit-picking';
import { UnitTracks } from '@/features/report/unit-tracks';
import { useUnitPick, type UnitPick } from '@/features/report/use-unit-pick';
import { useIsMobile } from '@/hooks/use-media-query';
import { countPeople, getCoverage, getGroupName } from '../progress';
import {
  buildUnitPoints,
  buildUnitTracks,
  countVolunteers,
  describeUnits,
  getFacts,
  getVillageSteps,
  getVolunteerSteps,
  groupVillages,
  groupVolunteers,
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

/** Why the charts of villages leave the screened people out. */
const NO_REGISTRY = {
  empty: 'ฐานข้อมูล อสม. ยังไม่มีข้อมูลของพื้นที่นี้',
  failed: 'โหลดฐานข้อมูล อสม. ไม่สำเร็จ',
} as const;

const describeRegistry = (
  status: ElderlySummaryResponse['registryStatus'],
  isRunning: boolean,
): string =>
  status === 'empty' || status === 'failed'
    ? `${NO_REGISTRY[status]} จึงยังไม่ทราบหมู่บ้านของผู้ที่คัดกรองแล้ว แถบแสดงเฉพาะผู้ที่${getGroupName('waiting', isRunning)}`
    : 'หมู่บ้านของผู้ที่คัดกรองแล้วได้จากฐานข้อมูล อสม. เพราะบัญชีของผู้ที่คัดกรองแล้วระบุเพียงตำบล';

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
                <td>{describeShare(getCoverage(unit))}</td>
                <td>{last ? describeShare(getCoverage(last)) : NO_DATA_LABEL}</td>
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
  waiting,
  isRunning,
  hasScreened,
  selected,
  onSelect,
}: {
  units: readonly ElderlyUnit[];
  summaryUnits: readonly ElderlySummaryUnit[];
  /** In the whole area on view. */
  waiting: number;
  isRunning: boolean;
  hasScreened: boolean;
  selected: string;
  onSelect: (code: string) => void;
}) {
  const [showsAll, setShowsAll] = useState(false);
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
  const first = villages
    .slice(0, FIRST_VILLAGES)
    .reduce((sum, village) => sum + (village.stages.waiting ?? 0), 0);
  const waits = isRunning ? 'ผู้รอคัดกรอง' : 'ผู้ที่ไม่ได้รับการคัดกรอง';
  const unitOf = (code: string) => groups.find((group) => group.code === code)?.unit;
  return (
    <>
      <p className="mb-3 max-w-[70ch] text-sm text-kram-soft">
        {keepWords(`หมู่บ้านเรียงจากแห่งที่มี${waits}มากที่สุด ความยาวของแถบคือจำนวนคน ชื่อหน่วยบริการอยู่ใต้ชื่อหมู่บ้าน`)}
      </p>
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
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-kram-rule pt-3">
          <p className="max-w-[60ch] text-sm text-kram-soft">
            {keepWords(
              showsAll
                ? `แสดงหมู่บ้านทั้ง ${formatCount(villages.length)} แห่ง`
                : `แสดงหมู่บ้าน ${FIRST_VILLAGES} แห่งแรก จากทั้งหมด ${formatCount(villages.length)} แห่ง ${waiting > 0 ? `มี${waits}รวม ${formatCount(first)} คน คิดเป็น${describeShare((first / waiting) * 100)} ของทั้งหมด` : ''}`,
            )}
          </p>
          <button
            type="button"
            aria-expanded={showsAll}
            onClick={() => setShowsAll(!showsAll)}
            className="min-h-10 rounded-lg border border-kram-control bg-white px-4 text-[15px] hover:border-kram-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
          >
            {showsAll ? `แสดงเฉพาะ ${FIRST_VILLAGES} แห่งแรก` : 'แสดงหมู่บ้านทั้งหมด'}
          </button>
        </div>
      )}
    </>
  );
}

function UnitCard({
  unit,
  year,
  budgetYear,
  isWide,
  onOpenList,
}: {
  unit: ElderlyUnit;
  year: FiscalYearProgress;
  budgetYear: string;
  /** Alone on the page instead of beside the chart. */
  isWide: boolean;
  onOpenList: () => void;
}) {
  const { isRunning } = year;
  return (
    <>
      <h3 className="text-lg font-semibold">{unit.name}</h3>
      <p className="text-[15px] text-kram-soft">
        {keepWords(
          [
            ...(unit.tambons.length > 0 ? [`ตำบล${joinThaiList(unit.tambons)}`] : []),
            `มีผู้สูงอายุในบัญชี ${formatCount(countPeople(unit))} คน`,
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
      <h4 className="mt-5 text-[15px] font-semibold">ประเด็นที่ควรหารือกับหน่วยบริการนี้</h4>
      <ul className="mt-1.5 list-disc space-y-1.5 pl-[18px] text-[15px] marker:text-kram-fill">
        {buildUnitPoints(unit, year, budgetYear).map((point) => (
          <li key={point}>{keepWords(point)}</li>
        ))}
      </ul>
      {unit.waiting > 0 && (
        <button
          type="button"
          onClick={onOpenList}
          className="mt-5 min-h-10 w-full rounded-lg sm:w-auto sm:px-6 bg-kram-fill px-4 py-2 text-[15px] font-semibold text-white hover:bg-kram focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
        >
          {keepWords(isRunning ? 'ดูรายชื่อผู้ที่ยังรอคัดกรอง' : 'ดูรายชื่อผู้ที่ไม่ได้รับการคัดกรอง')}
        </button>
      )}
    </>
  );
}

function UnitVillages({
  unit,
  isRunning,
  registryStatus,
}: {
  unit: ElderlyUnit;
  isRunning: boolean;
  registryStatus: ElderlySummaryResponse['registryStatus'];
}) {
  const hasScreened = registryStatus === 'ok';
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
      <h3 className="text-[17px] font-semibold">ผู้สูงอายุของ {unit.name} จำแนกตามหมู่บ้าน</h3>
      <p className="mb-3 mt-1 max-w-[90ch] text-sm text-kram-soft">
        {keepWords(describeRegistry(registryStatus, isRunning))}
      </p>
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
  units: { units, withoutUnit, withoutPeople },
  summaryUnits,
  waiting,
  registryStatus,
  year,
  budgetYear,
  view,
  onViewChange,
  pick,
  onOpenList,
}: {
  units: ReturnType<typeof buildUnits>;
  summaryUnits: readonly ElderlySummaryUnit[];
  /** In the whole area on view. */
  waiting: number;
  registryStatus: ElderlySummaryResponse['registryStatus'];
  year: FiscalYearProgress;
  budgetYear: string;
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
  const withoutVolunteer = units.reduce((sum, u) => sum + u.withoutVolunteer, 0);
  const { unit, select, cardRef } = useUnitPick(units, byCoverage[0], pick);
  const hasScreened = registryStatus === 'ok';

  const notes = [
    ...(withoutUnit > 0
      ? [`มีผู้สูงอายุ ${formatCount(withoutUnit)} คนที่ยังระบุหน่วยบริการไม่ได้ จึงไม่อยู่ในหน่วยบริการใด`]
      : []),
    ...(withoutPeople.length > 0
      ? [
          `ไม่พบผู้สูงอายุของ ${joinThaiList(withoutPeople)} ในบัญชีของปีงบประมาณ ${budgetYear} จึงไม่อยู่ในส่วนนี้`,
        ]
      : []),
  ].map((note) => (
    <p key={note} className="mt-3 text-sm text-kram-soft">
      {keepWords(note)}
    </p>
  ));
  if (!unit) return notes.length > 0 ? <div>{notes}</div> : null;

  const card = (
    <UnitCard
      unit={unit}
      year={year}
      budgetYear={budgetYear}
      isWide={units.length === 1}
      onOpenList={() => onOpenList(unit.code)}
    />
  );
  const villages = (
    <UnitVillages unit={unit} isRunning={isRunning} registryStatus={registryStatus} />
  );

  if (units.length === 1) {
    return (
      <section aria-labelledby="elderly-units-heading">
        <h2 id="elderly-units-heading" className="text-xl font-semibold lg:text-2xl">
          {isRunning ? 'งานค้างอยู่ที่ อสม. และหมู่บ้านใด' : 'ผลงานของหน่วยบริการนี้เป็นอย่างไร'}
        </h2>
        <div className="mt-4 rounded-xl border border-kram-rule bg-white">
          <div className="px-4 py-5 sm:px-6">{card}</div>
          {countVolunteers(unit) > 0 && (
            <div className="border-t border-kram-rule px-4 py-5 sm:px-6">
              <SegmentedBar
                title={`อสม. ${formatCount(countVolunteers(unit))} คน จำแนกตามความคืบหน้าของการคัดกรอง`}
                segments={getVolunteerSteps(isRunning).map((step) => ({
                  label: step.short,
                  count: unit.volunteers[step.key].volunteers,
                  color: step.color,
                }))}
              />
            </div>
          )}
          {villages}
        </div>
        {notes}
      </section>
    );
  }

  return (
    <section aria-labelledby="elderly-units-heading">
      <h2 id="elderly-units-heading" className="text-xl font-semibold lg:text-2xl">
        {isRunning ? 'งานค้างอยู่ที่หน่วยบริการ อสม. และหมู่บ้านใด' : 'ผลงานของแต่ละหน่วยบริการเป็นอย่างไร'}
      </h2>
      <p className="mt-1 max-w-[90ch]">
        {keepWords(describeUnits(units, { isRunning, hasScreened }))}
      </p>
      <p className="text-[15px] text-kram-soft">
        กดที่ชื่อหรือแถบของหน่วยบริการเพื่อดูประเด็นที่ควรหารือและข้อมูลรายหมู่บ้าน
      </p>
      <div className="mt-3">
        <ChoiceButtons<BacklogView>
          label="มุมมอง"
          options={[
            ['coverage', 'รายหน่วยบริการ'],
            ['volunteers', 'อสม. ที่เริ่มคัดกรองแล้ว'],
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
                <p className="mb-3 max-w-[70ch] text-sm text-kram-soft">
                  {keepWords(
                    'แถบแสดงผู้สูงอายุที่ได้รับการคัดกรองแล้ว คิดเป็นร้อยละของผู้สูงอายุทั้งหมดในบัญชีของหน่วยบริการนั้น เรียงจากหน่วยบริการที่คัดกรองได้น้อยที่สุด',
                  )}
                </p>
                <UnitTracks
                  units={tracks}
                  done="ผู้ที่คัดกรองแล้ว"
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
              <>
                <UnitStageMix
                  units={volunteers}
                  steps={getVolunteerSteps(isRunning)}
                  note={keepWords(
                    `แถบแสดง อสม. ทั้งหมดของหน่วยบริการ จำแนกตามความคืบหน้าของการคัดกรอง เรียงจากหน่วยบริการที่มีสัดส่วน อสม. ที่${isRunning ? 'ยัง' : ''}ไม่ได้คัดกรองผู้ใดมากที่สุด`,
                  )}
                  selected={unit.code}
                  onSelect={select}
                />
                {withoutVolunteer > 0 && (
                  <p className="mt-3 text-sm text-kram-soft">
                    {keepWords(
                      `มีผู้ที่${getGroupName('waiting', isRunning)} ${formatCount(withoutVolunteer)} คนที่บัญชีไม่ระบุชื่อ อสม. ผู้รับผิดชอบ จึงไม่ได้นับรวมในกราฟนี้`,
                    )}
                  </p>
                )}
              </>
            )}
            {view === 'villages' && (
              <VillageRanking
                units={units}
                summaryUnits={summaryUnits}
                waiting={waiting}
                isRunning={isRunning}
                hasScreened={hasScreened}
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
      {notes}
    </section>
  );
}
