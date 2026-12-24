import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MobileCardList } from '@/components/ui/mobile-card-list';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { adminAuditLogsQueryOptions } from './queries';

export function AdminAuditTab() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showSync, setShowSync] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const { data, isPending, isError, refetch } = useQuery(
    adminAuditLogsQueryOptions({
      page,
      action,
      search: debouncedSearch,
      dateFrom,
      dateTo,
      hideSync: !showSync,
    }),
  );

  const records = data?.records ?? [];
  const actions = data?.actions ?? [];
  const total = data?.total ?? 0;
  const hiddenSyncCount = data?.hiddenSyncCount ?? 0;
  const pages = data?.pages ?? 0;
  const currentPage = data?.page ?? page;

  function resetFilters() {
    setAction('');
    setSearchInput('');
    setDebouncedSearch('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 items-end">
        <div className="relative col-span-2 sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
          <Search
            className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(1);
            }}
            placeholder="ค้นหาอีเมลหรือรายละเอียด…"
            aria-label="ค้นหาบันทึกการใช้งาน"
            className="pl-9 h-10 sm:h-9"
          />
        </div>

        <select
          aria-label="กรองตามประเภทเหตุการณ์"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          className="col-span-2 sm:col-span-1 h-10 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">ทุกเหตุการณ์</option>
          {actions.map((act) => (
            <option key={act} value={act}>
              {act}
            </option>
          ))}
        </select>

        <div className="space-y-1">
          <Label htmlFor="audit-date-from" className="text-[11px] text-muted-foreground block">
            ตั้งแต่วันที่
          </Label>
          <Input
            id="audit-date-from"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="h-10 sm:h-9 sm:w-40"
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="audit-date-to" className="text-[11px] text-muted-foreground block">
            ถึงวันที่
          </Label>
          <Input
            id="audit-date-to"
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="h-10 sm:h-9 sm:w-40"
          />
        </div>

        {(action || searchInput || dateFrom || dateTo) && (
          <Button type="button" variant="ghost" onClick={resetFilters} className="h-10 sm:h-9">
            ล้างตัวกรอง
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
        <p role="status">
          พบทั้งหมด {total.toLocaleString('th-TH')} รายการ (อ่านอย่างเดียว • 50 รายการ/หน้า)
          {hiddenSyncCount > 0 && (
            <span className="block font-medium text-foreground sm:ml-2 sm:inline">
              ซ่อนการซิงก์ {hiddenSyncCount.toLocaleString('th-TH')} รายการ
            </span>
          )}
        </p>
        {!action && (
          <label className="flex min-h-10 sm:min-h-9 cursor-pointer items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={showSync}
              onChange={(e) => {
                setShowSync(e.target.checked);
                setPage(1);
              }}
              className="size-4 rounded border-input accent-primary"
            />
            <span>แสดงการซิงก์ด้วย</span>
          </label>
        )}
      </div>

      {isPending ? (
        <div role="status" className="py-12 text-center text-sm text-muted-foreground">
          กำลังโหลดบันทึกการใช้งาน…
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 flex-shrink-0" aria-hidden="true" />
            <span>โหลดบันทึกการใช้งานไม่สำเร็จ</span>
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            className="gap-1.5 h-10 sm:h-9"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>ลองใหม่</span>
          </Button>
        </div>
      ) : records.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted-foreground border rounded-xl bg-muted/20">
          ไม่พบบันทึกการใช้งานตามเงื่อนไขที่เลือก
        </div>
      ) : (
        <>
          <div className="hidden md:block rounded-xl border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>วัน-เวลา (ICT)</TableHead>
                  <TableHead>เหตุการณ์</TableHead>
                  <TableHead>ผู้ใช้งาน</TableHead>
                  <TableHead>ขอบเขต</TableHead>
                  <TableHead>รายละเอียด</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                      {r.timestampIct}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono text-[11px]">
                        {r.action}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{r.email || '—'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {r.scope || '—'}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-[360px] break-words">
                      {r.details || '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <MobileCardList
            records={records}
            getKey={(r) => r.id}
            page={currentPage}
            totalPages={Math.max(pages, 1)}
            pageSize={50}
            total={total}
            startIndex={(currentPage - 1) * 50}
            onPageChange={(next) => setPage(next)}
            renderCard={(r) => (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {r.action}
                  </Badge>
                  <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    {r.timestampIct}
                  </span>
                </div>
                <p className="font-mono text-xs">
                  {r.email || '—'}
                  {r.scope ? ` • ขอบเขต: ${r.scope}` : ''}
                </p>
                {r.details && (
                  <p className="text-xs text-muted-foreground break-words">{r.details}</p>
                )}
              </div>
            )}
          />

          {pages > 1 && (
            <div className="hidden md:flex items-center justify-between gap-2 pt-2">
              <span className="text-xs text-muted-foreground tabular-nums">
                หน้า {currentPage} / {pages}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="gap-1 h-9"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  <span>ก่อนหน้า</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= pages}
                  onClick={() => setPage((p) => Math.min(pages, p + 1))}
                  className="gap-1 h-9"
                >
                  <span>ถัดไป</span>
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
