import { Search } from 'lucide-react';
import { useRef, type Ref } from 'react';
import { NCDS_STAGES, type NcdsStage } from '@shared/index';
import { formatCount, keepWords } from '@/features/overview/format';
import { NCDS_ITEM_LABELS } from '@/features/overview/roster';
import { useMediaQuery } from '@/hooks/use-media-query';
import { getStageText } from '../progress';
import type { UnitProgress } from '../units';
import {
  describeResult,
  filterVolunteers,
  suggestFilters,
  type VolunteerFilters,
  type VolunteerRow,
} from '../volunteers';
import { NcdsExcelExport } from './ncds-excel-export';

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill';
const CONTROL = `min-h-11 w-full rounded-lg border border-kram-control bg-white px-3 text-base text-kram-ink sm:text-[15px] ${FOCUS_RING}`;
const PAGE_SIZE = { table: 20, cards: 10 };

/** Filled = done. `label` names the item where no column heading does. */
function Mark({ done, isRunning, label }: { done: boolean; isRunning: boolean; label?: string }) {
  const state = done ? 'ทำแล้ว' : `${isRunning ? 'ยัง' : ''}ไม่ได้ทำ`;
  return (
    <span
      role="img"
      aria-label={label ? `${label}: ${state}` : state}
      className={`inline-block size-4 flex-none rounded-full border-2 align-middle ${
        done ? 'border-kram-fill bg-kram-fill' : 'border-kram-soft bg-white'
      }`}
    />
  );
}

const formatCitizens = (row: VolunteerRow) =>
  row.citizens === null ? 'ไม่ระบุ' : formatCount(row.citizens);

function VolunteerTable({ rows, isRunning }: { rows: VolunteerRow[]; isRunning: boolean }) {
  const head = 'px-2 py-2.5 align-bottom font-semibold';
  return (
    <table className="w-full text-[15px]">
      <caption className="sr-only">รายชื่อ อสม. และผลงานแต่ละรายการ</caption>
      <thead className="border-b border-kram-rule text-sm">
        <tr>
          <th scope="col" className={`${head} pl-5 text-left`}>
            ชื่อ อสม.
          </th>
          <th scope="col" className={`${head} text-left`}>
            หน่วยบริการ
          </th>
          {NCDS_ITEM_LABELS.map((label) => (
            <th key={label} scope="col" className={`${head} w-[76px] text-center`}>
              {keepWords(label)}
            </th>
          ))}
          <th scope="col" className={`${head} w-[92px] text-right`}>
            {keepWords('คัดกรองประชาชนได้ (คน)')}
          </th>
          {isRunning && (
            <th scope="col" className={`${head} w-[150px] pl-5 pr-5 text-left`}>
              งานที่ควรทำต่อ
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} className="border-b border-kram-rule last:border-b-0 hover:bg-kram-wash">
            <th scope="row" className="py-2.5 pl-5 pr-2 text-left font-semibold">
              {row.name}
            </th>
            <td className="px-2 py-2.5">{row.unitName}</td>
            {row.items.map((done, item) => (
              <td key={item} className="px-2 py-2.5 text-center">
                <Mark done={done} isRunning={isRunning} />
              </td>
            ))}
            <td className="px-2 py-2.5 text-right">{formatCitizens(row)}</td>
            {isRunning && (
              <td className={`py-2.5 pl-5 pr-5 ${row.nextItem ? '' : 'text-kram-soft'}`}>
                {keepWords(row.nextItem ?? getStageText(isRunning).complete.name)}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function VolunteerCards({ rows, isRunning }: { rows: VolunteerRow[]; isRunning: boolean }) {
  return (
    <ul className="overflow-hidden md:grid md:grid-cols-2">
      {rows.map((row, i) => (
        <li key={i} className="-mt-px border-t border-kram-rule px-4 py-3.5">
          <p className="font-semibold">{row.name}</p>
          <p className="text-sm text-kram-soft">{row.unitName}</p>
          <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
            {row.items.map((done, item) => {
              const label = NCDS_ITEM_LABELS[item] ?? '';
              return (
                <li key={label} className="flex items-center gap-2">
                  <Mark done={done} isRunning={isRunning} label={label} />
                  <span aria-hidden="true">{keepWords(label)}</span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[15px]">
            {keepWords(
              row.citizens === null
                ? 'ไม่ได้ระบุจำนวนประชาชนที่คัดกรอง'
                : `คัดกรองประชาชนได้ ${formatCitizens(row)} คน`,
            )}
          </p>
          {isRunning && (
            <p className="text-[15px] font-medium">
              {keepWords(
                row.nextItem
                  ? `งานที่ควรทำต่อ: ${row.nextItem}`
                  : getStageText(isRunning).complete.name,
              )}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function Pager({
  page,
  pages,
  onChange,
}: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
}) {
  // `aria-disabled` and not `disabled`, so the button keeps the focus on the first and last page
  const step = (to: number, text: string) => {
    const isOff = to < 1 || to > pages;
    return (
      <button
        type="button"
        aria-disabled={isOff}
        onClick={() => !isOff && onChange(to)}
        className={`min-h-11 rounded-lg border border-kram-control bg-white px-4 text-[15px] ${
          isOff ? 'cursor-not-allowed text-kram-soft opacity-60' : 'hover:border-kram-fill'
        } ${FOCUS_RING}`}
      >
        {text}
      </button>
    );
  };
  return (
    <nav
      aria-label="หน้าของรายชื่อ อสม."
      className="flex flex-wrap items-center justify-between gap-3 border-t border-kram-rule px-4 py-3 sm:px-5"
    >
      <p aria-live="polite" className="text-[15px] text-kram-soft">
        หน้าที่ {formatCount(page)} จาก {formatCount(pages)} หน้า
      </p>
      <div className="flex gap-2">
        {step(page - 1, 'หน้าก่อน')}
        {step(page + 1, 'หน้าถัดไป')}
      </div>
    </nav>
  );
}

export function VolunteerSection({
  rows,
  units,
  filters,
  onFiltersChange,
  page,
  onPageChange,
  headingRef,
  onShowTop,
  budgetYear,
  isRunning,
  canSearchNames,
}: {
  rows: readonly VolunteerRow[];
  units: readonly UnitProgress[];
  filters: VolunteerFilters;
  onFiltersChange: (filters: VolunteerFilters) => void;
  page: number;
  onPageChange: (page: number) => void;
  headingRef: Ref<HTMLHeadingElement>;
  /** Moves the focus to the heading of the list. */
  onShowTop: () => void;
  budgetYear?: string;
  isRunning: boolean;
  /** False while the worker masks the names for this user (#99). */
  canSearchNames: boolean;
}) {
  // One of the two is rendered, so that screen readers never meet the list twice
  const showCards = useMediaQuery('(max-width: 1023px)');
  const listRef = useRef<HTMLDivElement>(null);
  const found = filterVolunteers(rows, filters);
  const pageSize = showCards ? PAGE_SIZE.cards : PAGE_SIZE.table;
  const pages = Math.max(1, Math.ceil(found.length / pageSize));
  const current = Math.min(page, pages);
  const shown = found.slice((current - 1) * pageSize, current * pageSize);
  const unitName = units.find((unit) => unit.code === filters.unitCode)?.name ?? null;
  // Stays the same while filters change, or the control would vanish from under the focus
  const hasUnitChoice = units.length > 1 || (units.length === 1 && rows.some((r) => !r.unitCode));
  const change = (next: Partial<VolunteerFilters>) => onFiltersChange({ ...filters, ...next });

  return (
    <section aria-labelledby="ncds-list-heading">
      <h2
        id="ncds-list-heading"
        ref={headingRef}
        tabIndex={-1}
        className="scroll-mt-4 text-xl font-semibold outline-none lg:text-2xl"
      >
        {isRunning ? 'รายชื่อ อสม. และงานที่ควรทำต่อ' : `รายชื่อ อสม. และผลงานในปีงบประมาณ ${budgetYear}`}
      </h2>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.4fr)]">
        <label className="text-sm font-medium sm:max-lg:col-span-2">
          ค้นหา
          <span className="relative mt-1 block">
            <Search
              aria-hidden="true"
              className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-kram-soft"
            />
            <input
              type="search"
              value={filters.search}
              onChange={(e) => change({ search: e.target.value })}
              placeholder={canSearchNames ? 'ชื่อ อสม. หน่วยบริการ หรือตำบล' : 'หน่วยบริการ หรือตำบล'}
              className={`${CONTROL} pl-9 placeholder:text-kram-soft`}
            />
          </span>
        </label>
        {hasUnitChoice && (
          <label className="text-sm font-medium">
            หน่วยบริการ
            <select
              value={filters.unitCode ?? ''}
              onChange={(e) => change({ unitCode: e.target.value || null })}
              className={`${CONTROL} mt-1`}
            >
              <option value="">ทุกหน่วยบริการ</option>
              {units.map((unit) => (
                <option key={unit.code} value={unit.code}>
                  {unit.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="text-sm font-medium">
          ขั้นของงาน
          <select
            value={filters.stage ?? ''}
            onChange={(e) => change({ stage: (e.target.value || null) as NcdsStage | null })}
            className={`${CONTROL} mt-1`}
          >
            <option value="">ทุกขั้น</option>
            {NCDS_STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {getStageText(isRunning)[stage].name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p role="status" className="max-w-[80ch]">
          {keepWords(describeResult(found.length, filters, unitName, isRunning))}
        </p>
        <NcdsExcelExport records={found.map((row) => row.record)} budgetYear={budgetYear} />
      </div>

      <div ref={listRef} className="mt-3 scroll-mt-4 rounded-xl border border-kram-rule bg-white">
        {found.length === 0 ? (
          <div className="px-5 py-9 text-center">
            {rows.length === 0 ? (
              <p>{isRunning ? 'ยัง' : ''}ไม่มีข้อมูลของ อสม. ในพื้นที่และปีงบประมาณที่เลือก</p>
            ) : (
              <>
                <p>ไม่พบ อสม. ที่ตรงกับเงื่อนไข ลองเปลี่ยนตัวกรองดังนี้</p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {suggestFilters(rows, filters).map((suggestion) => (
                    <button
                      key={suggestion.label}
                      type="button"
                      onClick={() => {
                        onFiltersChange(suggestion.filters);
                        // This button is about to go, and the focus with it
                        onShowTop();
                      }}
                      className={`min-h-11 rounded-lg border border-kram-control bg-white px-4 text-[15px] hover:border-kram-fill ${FOCUS_RING}`}
                    >
                      {suggestion.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : showCards ? (
          <VolunteerCards rows={shown} isRunning={isRunning} />
        ) : (
          <VolunteerTable rows={shown} isRunning={isRunning} />
        )}
        {pages > 1 && (
          <Pager
            page={current}
            pages={pages}
            onChange={(next) => {
              onPageChange(next);
              // A new page is read from its top
              if ((listRef.current?.getBoundingClientRect().top ?? 0) < 0) {
                listRef.current?.scrollIntoView({ block: 'start' });
              }
            }}
          />
        )}
      </div>
      {found.length > 0 && (
        <p className="mt-2 text-sm text-kram-soft">
          วงกลมทึบหมายถึงทำรายการนั้นแล้ว ส่วนวงกลมโปร่งหมายถึง{isRunning ? 'ยัง' : ''}ไม่ได้ทำ
        </p>
      )}
    </section>
  );
}
