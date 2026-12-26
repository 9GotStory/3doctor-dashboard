import { useId, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { StageLegend } from '@/features/report/stage-bars';
import { formatUnitName } from '@/lib/unit';
import type { VolunteersStarted } from '@/types/api';
import { formatCount, formatShare, keepWords } from '../format';
import { volunteersStartedQueryOptions } from '../queries';
import {
  countVolunteers,
  countWaiting,
  describeStart,
  sortStartUnits,
  startSteps,
  startWords,
  UNITS_SHOWN,
  type StartUnit,
} from '../volunteer-start';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill';
const NAME_AND_BAR = 'lg:grid lg:grid-cols-[236px_minmax(0,1fr)] lg:items-center lg:gap-x-[18px]';
const ROW_GRID =
  'grid grid-cols-[1fr_auto_20px] items-center gap-x-2.5 gap-y-1 lg:grid-cols-[236px_minmax(0,1fr)_126px_126px_20px] lg:gap-x-[18px]';

type OpenVolunteers = (unitCode: string) => void;

function SplitBar({
  name,
  counts,
  isRunning,
}: {
  name: string;
  counts: readonly number[];
  isRunning: boolean;
}) {
  const nameId = useId();
  const total = counts.reduce((sum, count) => sum + count, 0);
  const parts = startSteps(isRunning)
    .map((step, i) => ({ ...step, count: counts[i] ?? 0 }))
    .filter(({ count }) => count > 0);
  return (
    <div className={NAME_AND_BAR}>
      <p id={nameId} className="text-[15px] leading-snug">
        <b className="font-semibold">{keepWords(name)}</b> {formatCount(total)} คน
      </p>
      <div
        aria-hidden="true"
        className={`mt-1 flex h-[38px] gap-0.5 overflow-hidden rounded-[5px] lg:mt-0 ${total > 0 ? '' : 'bg-kram-track'}`}
      >
        {parts.map(({ key, short, color, count }) => {
          const share = (count / total) * 100;
          return (
            <span
              key={key}
              title={`${short} ${formatCount(count)} คน (${formatShare(share)})`}
              style={{ flex: `${count} 0 3px`, background: color }}
              className={`@container flex min-w-0 items-center overflow-hidden text-sm font-semibold ${
                key === 'none' ? 'justify-start pl-2.5 text-white' : 'justify-center'
              }`}
            >
              {key !== 'unmatched' && (
                <span className="hidden @min-[2.25rem]:inline">{formatCount(count)}</span>
              )}
            </span>
          );
        })}
      </div>
      <ul aria-labelledby={nameId} className="sr-only">
        {parts.map(({ key, short, count }) => (
          <li key={key}>
            {short} {formatCount(count)} คน
          </li>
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
  if (!onOpen || unit.volunteers[0] === 0) return null;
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
  const held = unit.waiting[0] ?? 0;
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
            className="absolute inset-y-0 left-0 rounded-[3px] bg-[#d5dcf1]"
            style={{ width: widthOf(waiting) }}
          />
          <span
            className="absolute inset-y-0 left-0 rounded-[3px] bg-kram-fill"
            style={{ width: widthOf(held) }}
          />
        </span>
        <span className="row-start-3 text-sm text-kram-soft lg:row-start-auto lg:text-right lg:text-[15px]">
          <span className="lg:sr-only">{keepWords('ผู้สูงอายุ')} </span>
          <b className="font-semibold text-kram-ink">{formatCount(held)}</b> จาก{' '}
          {formatCount(waiting)}
        </span>
        <span className="row-start-3 text-right text-sm text-kram-soft lg:row-start-auto lg:text-[15px]">
          <span className="lg:sr-only">อสม. </span>
          <b className="font-semibold text-kram-ink">
            {formatCount(unit.volunteers[0] ?? 0)}
          </b> จาก {formatCount(countVolunteers(unit))}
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
  if (sorted.length === 0) return null;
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
            <span className="size-3 rounded-sm bg-[#d5dcf1]" />
            ที่เหลือ
          </li>
        </ul>
        <div
          aria-hidden="true"
          className={`pb-1.5 text-sm text-kram-soft max-lg:hidden ${ROW_GRID}`}
        >
          <span>หน่วยบริการ</span>
          <span />
          <span className="text-right">{keepWords('ผู้สูงอายุ')} (คน)</span>
          <span className="text-right">อสม. ที่{notStarted}</span>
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

/** การเริ่มงานของ อสม.: the jobs each อสม. has started, and the people waiting with them (ADR-0025). */
export function VolunteerStartSection({
  budgetYear,
  tambons,
  units,
  isRunning,
  onOpenVolunteers,
}: {
  budgetYear?: string;
  tambons: string[];
  units: string[];
  /** The fiscal year on view has not ended. */
  isRunning: boolean;
  /** Opens the อสม. of a unit who have not started, on the elderly tab. */
  onOpenVolunteers?: OpenVolunteers;
}) {
  const headingId = useId();
  const { data, isPending, isPlaceholderData, isFetching, refetch } = useQuery({
    ...volunteersStartedQueryOptions(budgetYear, tambons, units),
    placeholderData: keepPreviousData,
  });
  const total = data?.total;
  const [onlyUnit] = data?.units.length === 1 ? data.units : [];

  return (
    <section aria-labelledby={headingId} aria-busy={isPlaceholderData}>
      <h2 id={headingId} className="mb-3 text-[21px] font-semibold leading-snug lg:text-2xl">
        การเริ่มงานของ อสม.
      </h2>
      <div className="overflow-hidden rounded-xl border border-kram-rule bg-white">
        {isPending ? (
          <div role="status" className="h-[620px] motion-safe:animate-pulse">
            <span className="sr-only">กำลังโหลดการเริ่มงานของ อสม.…</span>
          </div>
        ) : !data ? (
          <p role="alert" className="px-4 py-6 text-[15px] sm:px-[22px]">
            โหลดการเริ่มงานของ อสม. ไม่สำเร็จ{' '}
            <button
              type="button"
              aria-disabled={isFetching}
              onClick={() => {
                if (!isFetching) void refetch();
              }}
              className={`min-h-10 rounded-sm text-kram-fill underline underline-offset-4 ${FOCUS_RING}`}
            >
              {isFetching ? 'กำลังโหลด…' : 'ลองใหม่'}
            </button>
          </p>
        ) : !total || countVolunteers(total) === 0 ? (
          <p className="px-4 py-6 text-[15px] text-kram-soft sm:px-[22px]">
            {keepWords(
              total
                ? 'ไม่มี อสม. ในพื้นที่ที่เลือก'
                : 'ปีงบประมาณนี้มีข้อมูลไม่ครบทั้ง 3 งาน จึงเทียบการเริ่มงานของ อสม. ไม่ได้',
            )}
          </p>
        ) : (
          <>
            <div className="px-4 pb-5 pt-5 sm:px-[22px]">
              <p className="mb-3.5 text-balance text-lg font-semibold leading-snug lg:text-xl">
                {keepWords(describeStart(total, isRunning))}
              </p>
              <StartBars figures={total} isRunning={isRunning} />
              {onlyUnit && (
                <VolunteersButton unit={onlyUnit} isRunning={isRunning} onOpen={onOpenVolunteers} />
              )}
            </div>
            {data.units.length > 1 && (
              <UnitList units={data.units} isRunning={isRunning} onOpen={onOpenVolunteers} />
            )}
          </>
        )}
      </div>
    </section>
  );
}
