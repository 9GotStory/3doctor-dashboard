import type { ReactNode, Ref } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { useMediaQuery } from '@/hooks/use-media-query';
import type { DashboardUnitOption, ElderlySummaryResponse } from '@/types/api';
import { formatCount, keepWords } from '@/features/overview/format';
import type { Village } from '@/features/report/villages';
import type { DashboardView, ElderlyView } from '@/lib/dashboard-view';
import { formatUnitName, narrowUnits } from '@/lib/unit';
import { explainRegistry } from '../priority';

const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill';
const FIELD = `min-h-10 w-full min-w-0 rounded-lg border border-kram-control bg-white px-3 text-base disabled:bg-kram-wash disabled:text-kram-soft ${FOCUS}`;
export const BUTTON = `inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-kram-control bg-white px-4 text-[15px] hover:border-kram-fill aria-disabled:cursor-default aria-disabled:border-kram-control aria-disabled:opacity-50 ${FOCUS}`;

/** Stays in the tab order while it cannot be used: a disabled button would drop the focus. */
function ActionButton({
  isOff,
  onClick,
  children,
}: {
  isOff: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-disabled={isOff}
      onClick={() => {
        if (!isOff) onClick();
      }}
      className={BUTTON}
    >
      {children}
    </button>
  );
}

export function Choice({
  label,
  value,
  onChange,
  disabled,
  selectRef,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  selectRef?: Ref<HTMLSelectElement>;
  children: ReactNode;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">
      {label}
      <select
        ref={selectRef}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={FIELD}
      >
        {children}
      </select>
    </label>
  );
}

const MANY = 'many';

export type ListChange = Partial<ElderlyView & Pick<DashboardView, 'tambons' | 'units'>>;

/** What every list of the tab is about, and the way to change it. */
export interface ListArea {
  tambons: string[];
  units: string[];
  /** Every unit the reader can see. */
  unitOptions: readonly DashboardUnitOption[];
  budgetYear: string;
  isRunning: boolean;
  onChange: (change: ListChange) => void;
}

/** The service unit of the whole page. Left out for a reader who has one only. */
export function UnitChoice({ tambons, units, unitOptions, onChange }: ListArea) {
  if (unitOptions.length < 2) return null;
  const sorted = narrowUnits(unitOptions, tambons, units).toSorted((a, b) =>
    formatUnitName(a.name).localeCompare(formatUnitName(b.name), 'th'),
  );
  return (
    <Choice
      label="หน่วยบริการ"
      value={units.length > 1 ? MANY : (units[0] ?? '')}
      // A village belongs to its unit
      onChange={(code) => onChange({ units: code ? [code] : [], village: null })}
    >
      <option value="">ทุกหน่วยบริการ</option>
      {units.length > 1 && (
        <option value={MANY} disabled>
          เลือกไว้ {formatCount(units.length)} แห่ง
        </option>
      )}
      {sorted.map((unit) => (
        <option key={unit.code} value={unit.code}>
          {formatUnitName(unit.name)}
        </option>
      ))}
    </Choice>
  );
}

export function SearchBox({
  placeholder,
  value,
  onChange,
}: {
  /** What can be searched for. */
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">
      ค้นหา
      <input
        type="search"
        autoComplete="off"
        maxLength={100}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${FIELD} placeholder:text-kram-soft`}
      />
    </label>
  );
}

export function DownloadButton({
  children,
  of,
  isBusy,
  disabled,
  onClick,
}: {
  children: string;
  /** Whose file it is, for screen readers. */
  of?: string;
  isBusy: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const Icon = isBusy ? Loader2 : Download;
  return (
    <ActionButton isOff={disabled} onClick={onClick}>
      <Icon
        aria-hidden="true"
        className={`size-4 flex-none ${isBusy ? 'motion-safe:animate-spin' : ''}`}
      />
      {isBusy ? 'กำลังเตรียมไฟล์…' : children}
      {of && (
        <>
          {' '}
          <span className="sr-only">ของ {of}</span>
        </>
      )}
    </ActionButton>
  );
}

export function DownloadError({ message }: { message: string | null }) {
  return (
    <p
      role="alert"
      className={message ? 'rounded-lg bg-kram-wash px-3 py-2 text-[15px]' : 'sr-only'}
    >
      {message && `ดาวน์โหลดไฟล์ไม่สำเร็จ: ${message} โปรดลองใหม่อีกครั้ง`}
    </p>
  );
}

export interface Column<T> {
  name: string;
  cell: (row: T) => ReactNode;
  isNumber?: boolean;
  /** Speaks for itself on a card, as a button does. */
  isPlain?: boolean;
}

/** A table on wide screens and one card per row on others. The first column names the row. */
export function ListTable<T>({
  caption,
  columns,
  rows,
  getKey,
}: {
  caption: string;
  columns: readonly [Column<T>, ...Column<T>[]];
  rows: readonly T[];
  getKey: (row: T, index: number) => string;
}) {
  const isWide = useMediaQuery('(min-width: 1024px)');
  const [title, ...others] = columns;
  if (!isWide) {
    return (
      <ul aria-label={caption} className="divide-y divide-kram-rule">
        {rows.map((row, i) => (
          <li key={getKey(row, i)} className="px-4 py-3 text-[15px]">
            {title.cell(row)}
            <dl className="mt-1.5 space-y-1.5">
              {others.map(({ name, cell, isPlain }) => (
                <div
                  key={name}
                  className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-x-3"
                >
                  <dt className={isPlain ? 'sr-only' : 'text-sm leading-6 text-kram-soft'}>
                    {keepWords(name)}
                  </dt>
                  <dd className={isPlain ? 'col-span-2' : 'min-w-0'}>{cell(row)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <table className="w-full text-[15px]">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b border-kram-rule align-bottom">
          {columns.map(({ name, isNumber }) => (
            <th
              key={name}
              scope="col"
              className={`px-3 py-2.5 text-sm font-semibold leading-snug ${isNumber ? 'text-right' : 'text-left'}`}
            >
              {keepWords(name)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-kram-rule">
        {rows.map((row, i) => (
          <tr key={getKey(row, i)}>
            <th scope="row" className="px-3 py-2.5 text-left align-top font-normal">
              {title.cell(row)}
            </th>
            {others.map(({ name, cell, isNumber }) => (
              <td key={name} className={`px-3 py-2.5 align-top ${isNumber ? 'text-right' : ''}`}>
                {cell(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Pager({
  page,
  pages,
  isLoading = false,
  onChange,
}: {
  page: number;
  pages: number;
  isLoading?: boolean;
  onChange: (page: number) => void;
}) {
  if (pages < 2) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-kram-rule px-4 py-3">
      <p className="text-sm text-kram-soft">
        หน้าที่ {formatCount(page)} จาก {formatCount(pages)} หน้า
      </p>
      <div className="flex gap-2">
        <ActionButton isOff={isLoading || page <= 1} onClick={() => onChange(page - 1)}>
          หน้าก่อน
        </ActionButton>
        <ActionButton isOff={isLoading || page >= pages} onClick={() => onChange(page + 1)}>
          หน้าถัดไป
        </ActionButton>
      </div>
    </div>
  );
}

/** The tambon goes to the next line as a whole when there is no room beside the village. */
export function VillageName({ village }: { village: Village }) {
  return (
    <>
      <span className="inline-block">
        หมู่ที่ {village.villageNo} {village.villageName}
      </span>{' '}
      <span className="inline-block">ต.{village.tambon}</span>
    </>
  );
}

/** The two lines of the first column: who or where, and the service unit. */
export function RowTitle({ name, note }: { name: ReactNode; note?: string }) {
  return (
    <>
      <span className="font-semibold">{name}</span>
      {note && <span className="block text-sm text-kram-soft">{note}</span>}
    </>
  );
}

export const LIST_FRAME = 'overflow-hidden rounded-xl border border-kram-rule bg-white';
export const FILTER_FRAME = 'rounded-xl border border-kram-rule bg-white px-3 py-4 sm:px-5';
export const FILTER_GRID = 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3';

/** Without the registry nobody is known to be ติดบ้าน or ติดเตียง. */
export function PriorityNote({ status }: { status: ElderlySummaryResponse['registryStatus'] }) {
  if (status === 'ok') return null;
  return (
    <p className="border-b border-kram-rule px-4 py-2.5 text-sm text-kram-soft">
      {keepWords(`${explainRegistry(status)} จำนวนที่ควรได้รับการคัดกรองก่อนจึงยังไม่รวมผู้ที่ติดบ้านหรือติดเตียง`)}
    </p>
  );
}
