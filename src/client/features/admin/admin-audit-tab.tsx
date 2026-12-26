import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatCount, formatDataDateTime } from '@/features/overview/format';
import {
  BUTTON,
  Choice,
  FIELD,
  FILTER_FRAME,
  LIST_FRAME,
  ListTable,
  Pager,
  SearchBox,
  type Column,
} from '@/features/report/list-parts';
import type { AdminAuditLogsResponse } from '@/types/api';
import { nameEvent } from './audit-events';
import { ListError, ListLoading } from './list-states';
import { adminAuditLogsQueryOptions } from './queries';

type AuditRecord = AdminAuditLogsResponse['records'][number];

const COLUMNS: readonly [Column<AuditRecord>, ...Column<AuditRecord>[]] = [
  {
    name: 'วันและเวลา',
    // Stored in Thai time, without its offset; the title keeps the seconds
    cell: (r) => (
      <span title={r.timestampIct} className="whitespace-nowrap">
        {formatDataDateTime(`${r.timestampIct.replace(' ', 'T')}+07:00`) ?? r.timestampIct}
      </span>
    ),
  },
  {
    name: 'เหตุการณ์',
    cell: (r) => (
      <span title={r.action} className="font-semibold wrap-anywhere lg:whitespace-nowrap">
        {nameEvent(r.action)}
      </span>
    ),
  },
  {
    name: 'บัญชี',
    cell: (r) => <span className="wrap-anywhere lg:whitespace-nowrap">{r.email || 'ไม่ระบุ'}</span>,
  },
  {
    name: 'ขอบเขต',
    cell: (r) =>
      r.scope === 'ALL' ? <span className="whitespace-nowrap">ทั้งอำเภอ</span> : r.scope || 'ไม่ระบุ',
  },
  {
    name: 'รายละเอียด',
    cell: (r) => <span className="wrap-anywhere">{r.details || 'ไม่มี'}</span>,
  },
];

function DateBox({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">
      {label}
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={FIELD}
      />
    </label>
  );
}

const NO_FILTERS = { action: '', dateFrom: '', dateTo: '' };

export function AdminAuditTab() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [showSync, setShowSync] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const { data, isPending, isError, isPlaceholderData, refetch } = useQuery(
    adminAuditLogsQueryOptions({ page, search, ...filters, hideSync: !showSync }),
  );

  function changeFilters(change: Partial<typeof NO_FILTERS>) {
    setFilters((now) => ({ ...now, ...change }));
    setPage(1);
  }

  const { action, dateFrom, dateTo } = filters;
  const hiddenSyncCount = data?.hiddenSyncCount ?? 0;

  return (
    <section aria-labelledby="admin-audit-heading" className="space-y-4">
      <h2 id="admin-audit-heading" className="text-xl font-semibold">
        บันทึกการใช้งาน
      </h2>

      <div className={FILTER_FRAME}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SearchBox
            placeholder="อีเมลหรือรายละเอียด"
            value={searchInput}
            onChange={(text) => {
              setSearchInput(text);
              setPage(1);
            }}
          />
          <Choice
            label="เหตุการณ์"
            value={action}
            onChange={(value) => changeFilters({ action: value })}
          >
            <option value="">ทุกเหตุการณ์</option>
            {(data?.actions ?? [action].filter(Boolean)).map((name) => (
              <option key={name} value={name}>
                {nameEvent(name)}
              </option>
            ))}
          </Choice>
          <DateBox
            label="ตั้งแต่วันที่"
            value={dateFrom}
            onChange={(value) => changeFilters({ dateFrom: value })}
          />
          <DateBox
            label="ถึงวันที่"
            value={dateTo}
            onChange={(value) => changeFilters({ dateTo: value })}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {/* Choosing one event decides by itself whether sync rows show */}
          {!action && (
            <label className="flex min-h-10 cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={showSync}
                onChange={(e) => {
                  setShowSync(e.target.checked);
                  setPage(1);
                }}
                className="size-4 accent-kram-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
              />
              แสดงการซิงก์ด้วย
            </label>
          )}
          {(action || searchInput || dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                changeFilters(NO_FILTERS);
                setSearchInput('');
                setSearch('');
              }}
              className={BUTTON}
            >
              ล้างตัวกรอง
            </button>
          )}
        </div>
      </div>

      {isPending ? (
        <ListLoading label="บันทึกการใช้งาน" />
      ) : isError ? (
        <ListError label="บันทึกการใช้งาน" onRetry={() => void refetch()} />
      ) : (
        <div>
          <p role="status" className="mb-2 text-[15px]">
            {data.total === 0
              ? 'ไม่พบรายการตามที่ค้นหา'
              : `พบ ${formatCount(data.total)} รายการ เรียงจากล่าสุด`}
            {hiddenSyncCount > 0 && ` ซ่อนการซิงก์ ${formatCount(hiddenSyncCount)} รายการ`}
          </p>
          {data.records.length > 0 && (
            <div className={LIST_FRAME}>
              <ListTable
                caption="บันทึกการใช้งาน"
                columns={COLUMNS}
                rows={data.records}
                getKey={(r) => String(r.id)}
              />
              <Pager
                page={data.page}
                pages={data.pages}
                isLoading={isPlaceholderData}
                onChange={setPage}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
