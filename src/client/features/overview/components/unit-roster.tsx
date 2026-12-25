import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { formatUnitName } from '@/lib/unit';
import type { DashboardOverviewUnitRow } from '@/types/api';
import { formatCount, formatShortPercent, joinThaiList, keepWords, NO_DATA_LABEL } from '../format';
import type { FiscalYearProgress } from '../pace';
import {
  describeMostWaiting,
  matchesFilter,
  ROSTER_FILTERS,
  ROSTER_SORTS,
  sortUnits,
  type RosterFilter,
  type RosterSort,
} from '../roster';
import { Meter } from './meter';

export type DrilldownModuleTab = 'ncds' | 'carb' | 'elderly';

type UnitRow = DashboardOverviewUnitRow;

interface Job {
  tab: DrilldownModuleTab;
  name: string;
  /** Fits a third of a phone screen. */
  shortName: string;
  basis: string;
  percent: (row: UnitRow) => number | null;
  remaining: { label: string; count: (row: UnitRow) => number; total: (row: UnitRow) => number };
}

const JOBS: readonly Job[] = [
  {
    tab: 'elderly',
    name: 'คัดกรองผู้สูงอายุ',
    shortName: 'ผู้สูงอายุ',
    basis: 'สัดส่วนที่คัดกรองแล้ว',
    percent: (row) => row.elderlyCoveragePercent,
    remaining: {
      label: 'รอคัดกรอง',
      count: (row) => row.elderlyWait,
      total: (row) => row.elderlyWait + row.elderlyScreened,
    },
  },
  {
    tab: 'ncds',
    name: '5 บทบาท NCDs',
    shortName: 'NCDs',
    basis: 'ค่าเฉลี่ยของ 6 รายการ',
    percent: (row) => row.ncdsAvgPercent,
    remaining: {
      label: 'อสม. ที่ยังไม่เริ่ม',
      count: (row) => row.ncdsNotStarted,
      total: (row) => row.ncdsTotal,
    },
  },
  {
    tab: 'carb',
    name: 'นับคาร์บ',
    shortName: 'นับคาร์บ',
    basis: 'ค่าเฉลี่ยของ 2 รายการ',
    percent: (row) => row.carbAvgPercent,
    remaining: {
      label: 'อสม. ที่ยังไม่เริ่ม',
      count: (row) => row.carbNotStarted,
      total: (row) => row.carbTotal,
    },
  },
];

const ROW_GRID =
  'lg:grid lg:grid-cols-[250px_repeat(3,minmax(0,1fr))_24px] lg:gap-x-[30px] lg:pl-[22px] lg:pr-[18px]';
const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill';

function Remaining({ job, row }: { job: Job; row: UnitRow }) {
  const { label, count, total } = job.remaining;
  return (
    <>
      {keepWords(label)} <b className="font-semibold text-kram-ink">{formatCount(count(row))}</b>{' '}
      จาก {formatCount(total(row))} คน
    </>
  );
}

function describeUnit(row: UnitRow): string {
  const volunteers = row.ncdsTotal || row.carbTotal;
  return [
    joinThaiList(row.coveredTambons.map((t) => `ต.${t}`)),
    `${formatCount(row.villageCount)} หมู่บ้าน`,
    ...(volunteers > 0 ? [`อสม. ${formatCount(volunteers)} คน`] : []),
  ]
    .filter(Boolean)
    .join(' ');
}

function UnitItem({
  row,
  previous,
  previousYear,
  todayPercent,
  open,
  onToggle,
  onDrillDown,
}: {
  row: UnitRow;
  previous: UnitRow | undefined;
  previousYear: string | null;
  todayPercent: number | null;
  open: boolean;
  onToggle: () => void;
  onDrillDown?: (unitCode: string, tab: DrilldownModuleTab) => void;
}) {
  const panelId = useId();
  const unitName = formatUnitName(row.unitName);

  return (
    <li className="border-t border-kram-rule first:border-t-0 lg:first:border-t">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={onToggle}
        className={`relative grid w-full grid-cols-3 items-center gap-x-4 gap-y-2 px-3.5 py-3 text-left lg:scroll-mt-20 lg:py-[13px] ${ROW_GRID} ${
          open ? 'bg-kram-wash' : 'hover:bg-[#f6f8fc]'
        } focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-kram-fill`}
      >
        <span className="col-span-3 pr-8 lg:col-span-1 lg:pr-0">
          <strong className="block font-semibold leading-snug">{unitName}</strong>
          <span className="text-sm text-kram-soft">{describeUnit(row)}</span>
        </span>
        {JOBS.map((job) => {
          const percent = job.percent(row);
          const previousPercent = previous ? job.percent(previous) : null;
          return (
            <span key={job.tab} className="block min-w-0">
              <span className="block text-sm text-kram-soft lg:sr-only">
                {keepWords(job.shortName)}{' '}
              </span>
              {percent === null ? (
                <span className="text-sm text-kram-soft">{NO_DATA_LABEL}</span>
              ) : (
                <>
                  <span className="flex items-center gap-1.5 lg:gap-3">
                    <Meter
                      percent={percent}
                      todayPercent={todayPercent}
                      previousPercent={previousPercent}
                    />
                    <span className="flex-[0_0_42px] text-right text-[15px] font-semibold lg:text-base">
                      {formatShortPercent(percent)}
                    </span>
                    {previousPercent !== null && (
                      <span className="sr-only">
                        {' '}
                        สิ้นปี {previousYear} ทำได้ {formatShortPercent(previousPercent)}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 hidden text-sm text-kram-soft lg:block">
                    <Remaining job={job} row={row} />
                  </span>
                </>
              )}
            </span>
          );
        })}
        <ChevronDown
          aria-hidden="true"
          className={`absolute right-3 top-4 size-5 text-kram-soft transition-transform motion-reduce:transition-none lg:static lg:justify-self-end ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div id={panelId} className="bg-kram-wash px-3.5 pb-4 pt-1 lg:px-[22px]">
          <ul className="mb-3 text-[15px] text-kram-soft lg:hidden">
            {JOBS.filter((job) => job.percent(row) !== null).map((job) => (
              <li key={job.tab}>
                {keepWords(job.name)} <Remaining job={job} row={row} />
              </li>
            ))}
          </ul>
          {onDrillDown && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-full text-[15px] font-semibold lg:mr-2 lg:w-auto">
                เปิดข้อมูลของหน่วยบริการนี้ในหน้า
              </span>
              {JOBS.map((job) => (
                <button
                  key={job.tab}
                  type="button"
                  aria-label={`เปิดหน้า ${job.name} ของ ${unitName}`}
                  onClick={() => onDrillDown(row.unitCode, job.tab)}
                  className={`min-h-10 rounded-lg border border-kram-control bg-white px-3.5 text-[15px] font-semibold text-kram-fill hover:border-kram-fill ${FOCUS_RING}`}
                >
                  {keepWords(job.name)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function describeUnmapped(row: UnitRow): string | null {
  const parts = [
    ...(row.elderlyScreened > 0 ? [`ผู้สูงอายุที่คัดกรองแล้ว ${formatCount(row.elderlyScreened)} คน`] : []),
    ...(row.elderlyWait > 0 ? [`ผู้สูงอายุที่รอคัดกรอง ${formatCount(row.elderlyWait)} คน`] : []),
    ...(row.ncdsTotal > 0 ? [`อสม. ในงาน NCDs ${formatCount(row.ncdsTotal)} คน`] : []),
    ...(row.carbTotal > 0 ? [`อสม. ในงานนับคาร์บ ${formatCount(row.carbTotal)} คน`] : []),
  ];
  return parts.length === 0 ? null : `ยอดรวมด้านบนรวม${joinThaiList(parts)} ซึ่งยังระบุหน่วยบริการไม่ได้`;
}

const SELECT_CLASS = `min-h-10 w-full rounded-lg border border-kram-control bg-white px-2.5 text-base text-kram-ink lg:text-[15px] ${FOCUS_RING}`;

export function UnitRoster({
  units,
  previousByCode,
  previousYear,
  progress,
  onDrillDown,
  actions,
}: {
  units: readonly UnitRow[];
  previousByCode: ReadonlyMap<string, UnitRow>;
  previousYear: string | null;
  progress: FiscalYearProgress;
  onDrillDown?: (unitCode: string, tab: DrilldownModuleTab) => void;
  actions?: (shownUnits: UnitRow[]) => ReactNode;
}) {
  const [selectedFilter, setFilter] = useState<RosterFilter>('all');
  const [sort, setSort] = useState<RosterSort>('progress');
  const [openUnit, setOpenUnit] = useState<string | null>(null);

  const rows = units.filter((row) => !row.isUnmapped);
  const unmapped = units.find((row) => row.isUnmapped);
  // A past year has no "today" to be behind of, and a job without data has nothing to ask about
  const canAsk: Record<RosterFilter, boolean> = {
    all: true,
    slow: progress.isRunning,
    wait: rows.some((row) => row.elderlyWait > 0),
    visit: rows.some((row) => row.ncdsTotal > 0),
    carb: rows.some((row) => row.carbTotal > 0),
  };
  const filters = ROSTER_FILTERS.filter(({ key }) => canAsk[key]);
  const filter = filters.find(({ key }) => key === selectedFilter) ?? ROSTER_FILTERS[0]!;
  const matching = (key: RosterFilter) =>
    rows.filter((row) =>
      matchesFilter(row, key, { elapsedPercent: progress.elapsedPercent, rows }),
    );
  const shown = sortUnits(matching(filter.key), sort);
  const todayPercent = progress.isRunning ? progress.elapsedPercent : null;
  const footnotes = [
    unmapped && describeUnmapped(unmapped),
    'สสอ.สอง เป็นผู้กำกับติดตาม จึงไม่อยู่ในรายการหน่วยบริการ',
  ].filter(Boolean);

  return (
    <section aria-labelledby="unit-roster-heading">
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div>
          <h2
            id="unit-roster-heading"
            className="text-[21px] font-semibold leading-snug lg:text-2xl"
          >
            หน่วยบริการ {formatCount(rows.length)} แห่ง
          </h2>
          <p className="text-[15px] text-kram-soft">กดที่ชื่อหน่วยบริการเพื่อเปิดข้อมูลของแต่ละงาน</p>
        </div>
        <div className="flex w-full flex-wrap items-end gap-2.5 lg:w-auto">
          <label className="grid min-w-0 flex-1 gap-0.5 text-sm text-kram-soft">
            เรียงตาม
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as RosterSort)}
              className={SELECT_CLASS}
            >
              {ROSTER_SORTS.map(({ key, label }) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {actions?.(shown)}
        </div>
      </div>

      <div
        role="group"
        aria-label="กรองหน่วยบริการ"
        className="mb-3 mt-4 flex flex-wrap gap-2 text-[15px]"
      >
        {filters.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter.key === key}
            onClick={() => setFilter(key)}
            className={`min-h-10 rounded-full border px-3.5 py-1.5 text-left ${FOCUS_RING} ${
              filter.key === key
                ? 'border-kram-fill bg-kram-fill text-white'
                : 'border-kram-control bg-white hover:border-kram-fill'
            }`}
          >
            {keepWords(label)}{' '}
            <b className="ml-1 font-semibold">{formatCount(matching(key).length)}</b>
          </button>
        ))}
      </div>
      {filter.key === 'wait' && (
        <p role="status" className="mb-2.5 text-[15px] text-kram-soft">
          {keepWords(describeMostWaiting(rows))}
        </p>
      )}

      <p className="mb-2.5 flex items-center gap-3 text-sm text-kram-soft">
        <span className="flex w-[84px] shrink-0">
          <Meter
            percent={46}
            todayPercent={todayPercent}
            previousPercent={previousYear ? 92 : null}
          />
        </span>
        <span>
          แถบแสดงสัดส่วนงานที่ทำแล้ว
          {progress.isRunning &&
            ` ขีดสีเหลืองแสดงวันนี้ ซึ่งเวลาผ่านไปแล้วร้อยละ ${Math.round(progress.elapsedPercent)} ของปีงบประมาณ`}
          {previousYear && ` วงกลมแสดงผลงานเมื่อสิ้นปีงบประมาณ ${previousYear}`}
        </span>
      </p>

      <div className="rounded-xl border border-kram-rule bg-white">
        <div
          aria-hidden="true"
          className={`sticky top-0 z-10 hidden rounded-t-xl bg-white pb-2.5 pt-3 font-semibold leading-snug ${ROW_GRID}`}
        >
          <span>หน่วยบริการ</span>
          {JOBS.map((job) => (
            <span key={job.tab}>
              {keepWords(job.name)}
              <span className="block text-sm font-normal text-kram-soft">
                {keepWords(job.basis)}
              </span>
            </span>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="border-kram-rule px-5 py-9 text-center text-kram-soft lg:border-t">
            {rows.length === 0
              ? 'ไม่มีหน่วยบริการในพื้นที่ที่เลือก'
              : 'ไม่มีหน่วยบริการที่ตรงกับตัวกรองนี้ กด “ทุกหน่วยบริการ” เพื่อดูทั้งหมด'}
          </p>
        ) : (
          <ul className="overflow-hidden rounded-b-xl max-lg:rounded-t-xl">
            {shown.map((row) => (
              <UnitItem
                key={row.unitCode}
                row={row}
                previous={previousByCode.get(row.unitCode)}
                previousYear={previousYear}
                todayPercent={todayPercent}
                open={openUnit === row.unitCode}
                onToggle={() => setOpenUnit(openUnit === row.unitCode ? null : row.unitCode)}
                onDrillDown={onDrillDown}
              />
            ))}
          </ul>
        )}
      </div>
      <p className="mt-3.5 max-w-[80ch] text-sm text-kram-soft">
        {keepWords(footnotes.join(' ส่วน '))}
      </p>
    </section>
  );
}
