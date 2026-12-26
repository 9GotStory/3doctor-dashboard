import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { StageLegend } from '@/features/report/stage-bars';
import { formatUnitName } from '@/lib/unit';
import type { DashboardOverviewUnitRow, VolunteersStarted } from '@/types/api';
import { formatCount, formatShare, keepWords } from '../format';
import { getFiscalYearProgress } from '../pace';
import { volunteersStartedQueryOptions } from '../queries';
import {
  countVolunteers,
  countWaiting,
  describeStart,
  describeUnmatched,
  REST_COLOR,
  sortStartUnits,
  startSteps,
  startWords,
  UNITS_SHOWN,
  type OpenPeople,
  type StartUnit,
} from '../volunteer-start';
import { LoadFailed } from './load-failed';
import { UnitVolunteerList } from './unit-volunteer-list';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill';
const NAME_AND_BAR = 'lg:grid lg:grid-cols-[236px_minmax(0,1fr)] lg:items-center lg:gap-x-[18px]';
const ROW_GRID =
  'grid grid-cols-[1fr_auto_20px] items-center gap-x-2.5 gap-y-1 lg:grid-cols-[236px_minmax(0,1fr)_126px_126px_20px] lg:gap-x-[18px]';

type OpenVolunteers = (unitCode: string) => void;

function SplitBar({
  name,
  partOf = '',
  counts,
  isRunning,
}: {
  name: string;
  /** Before the name of a part, where the parts are not those of `name` itself. */
  partOf?: string;
  counts: readonly number[];
  isRunning: boolean;
}) {
  const nameId = useId();
  const total = counts.reduce((sum, count) => sum + count, 0);
  const parts = startSteps(isRunning)
    .map((step, i) => {
      const count = counts[i] ?? 0;
      const label = step.key === 'unmatched' ? step.short : `${partOf}${step.short}`;
      const share = formatShare((count / total) * 100);
      return { ...step, count, text: `${label} ${formatCount(count)} คน (${share})` };
    })
    .filter(({ count }) => count > 0);
  return (
    <div className={NAME_AND_BAR}>
      <p id={nameId} className="text-[15px] leading-snug">
        <b className="font-semibold">{keepWords(name)}</b> {keepWords(`${formatCount(total)} คน`)}
      </p>
      <div
        aria-hidden="true"
        className={`mt-1 flex h-[38px] gap-0.5 overflow-hidden rounded-[5px] lg:mt-0 ${total > 0 ? '' : 'bg-kram-track'}`}
      >
        {parts.map(({ key, color, count, text }) => (
          <span
            key={key}
            title={text}
            style={{ flex: `${count} 0 3px`, background: color }}
            className={`@container flex min-w-0 items-center overflow-hidden text-sm font-semibold ${
              key === 'none' ? 'justify-start pl-2.5 text-white' : 'justify-center'
            }`}
          >
            <span
              className={`hidden @min-[2.25rem]:inline ${key === 'unmatched' ? 'rounded-sm bg-white px-1' : ''}`}
            >
              {formatCount(count)}
            </span>
          </span>
        ))}
      </div>
      <ul aria-labelledby={nameId} className="sr-only">
        {parts.map(({ key, text }) => (
          <li key={key}>{text}</li>
        ))}
      </ul>
    </div>
  );
}

function StartBars({ figures, isRunning }: { figures: VolunteersStarted; isRunning: boolean }) {
  const steps = startSteps(isRunning);
  return (
    <div>
      <div aria-hidden="true">
        <StageLegend steps={figures.waitingUnmatched > 0 ? steps : steps.slice(0, -1)} />
      </div>
      <div className="space-y-3">
        <SplitBar name="อสม." counts={figures.volunteers} isRunning={isRunning} />
        <SplitBar
          name={startWords(isRunning).waiting}
          partOf="อยู่กับ อสม. ที่"
          counts={[...figures.waiting, figures.waitingUnmatched]}
          isRunning={isRunning}
        />
      </div>
    </div>
  );
}

function VolunteersButton({
  unit,
  isRunning,
  onOpen,
}: {
  unit: StartUnit;
  isRunning: boolean;
  onOpen: OpenVolunteers | undefined;
}) {
  // The list knows an อสม. only from the people they screened or who wait with them
  if (!onOpen || unit.waiting[0] === 0) return null;
  const label = `รายชื่อ อสม. ที่${startWords(isRunning).notStarted}คัดกรองผู้สูงอายุ`;
  return (
    <button
      type="button"
      aria-label={`${label} ของ ${formatUnitName(unit.unitName)}`}
      onClick={() => onOpen(unit.unitCode)}
      className={`mt-3.5 min-h-10 rounded-lg border border-kram-fill bg-kram-fill px-3.5 py-1.5 text-[15px] font-semibold text-white hover:bg-kram ${FOCUS_RING}`}
    >
      {keepWords(label)}
    </button>
  );
}

function UnitItem({
  unit,
  mostWaiting,
  isRunning,
  onOpen,
}: {
  unit: StartUnit;
  mostWaiting: number;
  isRunning: boolean;
  onOpen: OpenVolunteers | undefined;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const words = startWords(isRunning);
  const [held] = unit.waiting;
  const waiting = countWaiting(unit);
  const widthOf = (people: number) => `${(people / mostWaiting) * 100}%`;
  return (
    <li className="border-t border-kram-rule">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
        className={`w-full px-4 py-2.5 text-left text-[15px] sm:px-[22px] ${ROW_GRID} ${
          open ? 'bg-kram-wash' : 'hover:bg-[#f6f8fc]'
        } focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-kram-fill`}
      >
        <strong className="col-span-2 font-semibold lg:col-span-1">
          {formatUnitName(unit.unitName)}
        </strong>
        <span
          aria-hidden="true"
          className="relative col-span-2 row-start-2 block h-3 lg:col-span-1 lg:row-start-auto"
        >
          <span
            className="absolute inset-y-0 left-0 rounded-[3px]"
            style={{ width: widthOf(waiting), background: REST_COLOR }}
          />
          <span
            className="absolute inset-y-0 left-0 rounded-[3px] bg-kram-fill"
            style={{ width: widthOf(held) }}
          />
        </span>
        <span className="row-start-3 whitespace-nowrap text-sm text-kram-soft lg:row-start-auto lg:text-right lg:text-[15px]">
          <span className="sr-only">
            {` ${words.waiting}อยู่กับ อสม. ที่${words.notStarted}ทั้ง 3 งาน `}
          </span>
          <span aria-hidden="true" className="lg:hidden">
            {keepWords('ผู้สูงอายุ')}{' '}
          </span>
          <b className="font-semibold text-kram-ink">{formatCount(held)}</b> จาก{' '}
          {keepWords(`${formatCount(waiting)} คน`)}
        </span>
        <span className="col-span-2 row-start-3 whitespace-nowrap text-right text-sm text-kram-soft lg:col-span-1 lg:row-start-auto lg:text-[15px]">
          <span className="sr-only">{` อสม. ที่${words.notStarted}ทั้ง 3 งาน `}</span>
          <span aria-hidden="true" className="lg:hidden">
            อสม.{' '}
          </span>
          <b className="font-semibold text-kram-ink">{formatCount(unit.volunteers[0])}</b> จาก{' '}
          {keepWords(`${formatCount(countVolunteers(unit))} คน`)}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`col-start-3 row-start-1 size-5 text-kram-soft transition-transform motion-reduce:transition-none lg:col-start-auto lg:row-start-auto ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {open && (
        <div id={panelId} className="bg-kram-wash px-4 pb-5 pt-1 sm:px-[22px]">
          <StartBars figures={unit} isRunning={isRunning} />
          <VolunteersButton unit={unit} isRunning={isRunning} onOpen={onOpen} />
        </div>
      )}
    </li>
  );
}

function UnitList({
  units,
  isRunning,
  onOpen,
}: {
  units: readonly StartUnit[];
  isRunning: boolean;
  onOpen: OpenVolunteers | undefined;
}) {
  const [showAll, setShowAll] = useState(false);
  const { notStarted, waiting } = startWords(isRunning);
  const sorted = sortStartUnits(units);
  const hidden = sorted.length - UNITS_SHOWN;
  const mostWaiting = Math.max(1, ...sorted.map(countWaiting));
  return (
    <div className="mt-7">
      <div className="px-4 sm:px-[22px]">
        <h3 className="text-base font-semibold">{keepWords(`${waiting}ของแต่ละหน่วยบริการ`)}</h3>
        <ul
          aria-hidden="true"
          className="mb-2 mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-kram-soft"
        >
          <li className="flex items-center gap-1.5">
            <span className="size-3 rounded-sm bg-kram-fill" />
            อยู่กับ อสม. ที่{notStarted}ทั้ง 3 งาน
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-3 rounded-sm" style={{ background: REST_COLOR }} />
            ที่เหลือ
          </li>
        </ul>
        <div
          aria-hidden="true"
          className={`pb-1.5 text-sm text-kram-soft max-lg:hidden ${ROW_GRID}`}
        >
          <span className="self-end">หน่วยบริการ</span>
          <span />
          <span className="self-end text-right">{keepWords('ผู้สูงอายุ')}</span>
          <span className="self-end text-right">
            อสม. ที่{notStarted}
            <br />
            ทั้ง 3 งาน
          </span>
        </div>
      </div>
      <ul>
        {(showAll ? sorted : sorted.slice(0, UNITS_SHOWN)).map((unit) => (
          <UnitItem
            key={unit.unitCode}
            unit={unit}
            mostWaiting={mostWaiting}
            isRunning={isRunning}
            onOpen={onOpen}
          />
        ))}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}
          className="min-h-11 w-full border-t border-kram-rule text-[15px] font-semibold text-kram-fill hover:bg-kram-wash focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-kram-fill"
        >
          {showAll ? `แสดงเฉพาะ ${UNITS_SHOWN} แห่งแรก` : `แสดงอีก ${formatCount(hidden)} แห่ง`}
        </button>
      )}
    </div>
  );
}

/**
 * การเริ่มงานของ อสม.: the jobs each อสม. has started, and the people waiting with them (ADR-0025).
 * The service units follow, or with one unit on view its อสม. by name (ADR-0026).
 */
export function VolunteerStartSection({
  budgetYear,
  tambons,
  units,
  onlyUnit,
  ready,
  onOpenVolunteers,
  onOpenPeople,
}: {
  budgetYear?: string;
  tambons: string[];
  units: string[];
  /** The one service unit on view, if there is one. */
  onlyUnit?: DashboardOverviewUnitRow;
  /** `false` while the page still shows the previous area or year. */
  ready: boolean;
  /** Opens the อสม. of a unit who have not started, on the elderly tab. */
  onOpenVolunteers?: OpenVolunteers;
  /** Opens the people waiting with one อสม., on the elderly tab. */
  onOpenPeople?: OpenPeople;
}) {
  const headingId = useId();
  // No figures of the area or year before while others load: nothing here would say whose they are
  const { data, errorUpdateCount, isFetching, refetch } = useQuery(
    volunteersStartedQueryOptions(budgetYear, tambons, units),
  );
  // Counted, not `isError`: a retry sets the query back to pending and would unmount its own button
  const failed = !data && errorUpdateCount > 0;
  const isRunning = data !== undefined && getFiscalYearProgress(data.budgetYear).isRunning;
  // The list of one unit adds up to its own figures; people of no unit are in the notes of the page
  const figures =
    data?.total && onlyUnit
      ? data.units.find(({ unitCode }) => unitCode === onlyUnit.unitCode)
      : data?.total;

  return (
    <section tabIndex={-1} aria-labelledby={headingId} className="outline-none">
      <h2 id={headingId} className="mb-3 text-[21px] font-semibold leading-snug lg:text-2xl">
        การเริ่มงานของ อสม.
      </h2>
      <div className="overflow-hidden rounded-xl border border-kram-rule bg-white">
        {failed ? (
          <LoadFailed isRetrying={isFetching} onRetry={refetch}>
            โหลดการเริ่มงานของ อสม. ไม่สำเร็จ
          </LoadFailed>
        ) : !data || !ready ? (
          <div role="status" className="h-[1110px] lg:h-[726px]">
            <span className="sr-only">กำลังโหลดการเริ่มงานของ อสม.…</span>
          </div>
        ) : !figures || countVolunteers(figures) === 0 ? (
          <p className="px-4 py-6 text-[15px] text-kram-soft sm:px-[22px]">
            {keepWords(
              data.total
                ? `ไม่มี อสม. ในพื้นที่ที่เลือก${onlyUnit && figures?.waitingUnmatched ? ` ${describeUnmatched(figures.waitingUnmatched, isRunning)}` : ''}`
                : `ปีงบประมาณนี้มีข้อมูลไม่ครบทั้ง 3 งาน จึง${onlyUnit ? 'ไม่แสดงรายชื่อ อสม.' : 'เทียบการเริ่มงานของ อสม. ไม่ได้'}`,
            )}
          </p>
        ) : (
          <>
            <div className="px-4 pb-5 pt-5 sm:px-[22px]">
              <p className="mb-3.5 text-balance text-lg font-semibold leading-snug lg:text-xl">
                {keepWords(describeStart(figures, isRunning))}
              </p>
              <StartBars figures={figures} isRunning={isRunning} />
            </div>
            {onlyUnit ? (
              <UnitVolunteerList
                key={`${data.budgetYear}|${onlyUnit.unitCode}|${tambons.join()}`}
                unit={onlyUnit}
                budgetYear={data.budgetYear}
                tambons={tambons}
                isRunning={isRunning}
                onOpenPeople={onOpenPeople}
              />
            ) : (
              data.units.length > 0 && (
                <UnitList units={data.units} isRunning={isRunning} onOpen={onOpenVolunteers} />
              )
            )}
          </>
        )}
      </div>
    </section>
  );
}
