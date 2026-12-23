import {
  Search,
  Download,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { ElderlyWaitRecord, ElderlySort, ElderlySortColumn } from '../types';
import { ELDERLY_PAGE_SIZE } from '../types';
import { sortWaitRecords } from '../utils';
import { downloadExcel, formatLocalDate } from '@/lib/excel';
import { formatUnitName } from '@/lib/unit';
import { useMemo, useState } from 'react';

interface Props {
  records: ElderlyWaitRecord[];
  budgetYear?: string;
}

function SortIcon({ column, sort }: { column: ElderlySortColumn; sort: ElderlySort | null }) {
  if (!sort || sort.column !== column)
    return <ChevronsUpDown className="size-3 text-muted-foreground/50" aria-hidden="true" />;
  return sort.direction === 'asc' ? (
    <ChevronUp className="size-3" aria-hidden="true" />
  ) : (
    <ChevronDown className="size-3" aria-hidden="true" />
  );
}

function getAriaSort(
  sort: ElderlySort | null,
  column: ElderlySortColumn,
): 'ascending' | 'descending' | 'none' {
  if (!sort || sort.column !== column) return 'none';
  return sort.direction === 'asc' ? 'ascending' : 'descending';
}

function normalizeVillageDisplayKey(record: ElderlyWaitRecord): {
  key: string;
  label: string;
  orderNo: number;
  tambon: string;
} | null {
  const tambon = String(record['ตำบล'] ?? '').trim();
  const rawMoo = String(record['หมู่ที่'] ?? '')
    .replace(/^'+/, '')
    .trim()
    .replace(/^0+(?=\d)/, '');
  if (!rawMoo) return null;
  const orderNo = Number.parseInt(rawMoo, 10);
  const villageName = String(record['ชื่อหมู่บ้าน'] ?? '').trim();
  const key = `${tambon}|${rawMoo}`;
  const label = villageName ? `หมู่ ${rawMoo} ${villageName}` : `หมู่ ${rawMoo}`;
  return {
    key,
    label,
    orderNo: Number.isFinite(orderNo) ? orderNo : 999,
    tambon,
  };
}

export function ElderlyWaitTable({ records, budgetYear }: Props) {
  const [search, setSearch] = useState('');
  const [villageFilter, setVillageFilter] = useState('');
  const [sort, setSort] = useState<ElderlySort | null>(null);

  const villageOptions = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; orderNo: number; tambon: string; count: number }
    >();
    const uniqueTambons = new Set<string>();
    for (const r of records) {
      const info = normalizeVillageDisplayKey(r);
      if (!info) continue;
      if (info.tambon) uniqueTambons.add(info.tambon);
      const existing = map.get(info.key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(info.key, { ...info, count: 1 });
      }
    }
    const multiTambon = uniqueTambons.size > 1;
    return Array.from(map.values())
      .sort((a, b) => a.tambon.localeCompare(b.tambon, 'th') || a.orderNo - b.orderNo)
      .map((item) => ({
        key: item.key,
        label: multiTambon && item.tambon ? `ต.${item.tambon} ${item.label}` : item.label,
        count: item.count,
      }));
  }, [records]);

  const effectiveVillageFilter = useMemo(
    () => (villageOptions.some((opt) => opt.key === villageFilter) ? villageFilter : ''),
    [villageOptions, villageFilter],
  );

  const filterKey = `${search}|${effectiveVillageFilter}|${budgetYear ?? ''}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: filterKey,
    page: 1,
  });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ key: filterKey, page: nextPage });
  const [exporting, setExporting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (effectiveVillageFilter && normalizeVillageDisplayKey(r)?.key !== effectiveVillageFilter) {
        return false;
      }
      if (!q) return true;
      const unitShort = r['หน่วยบริการ'] ? formatUnitName(String(r['หน่วยบริการ'])).toLowerCase() : '';
      if (unitShort.includes(q)) return true;
      return Object.values(r).some((v) => v != null && String(v).toLowerCase().includes(q));
    });
  }, [records, search, effectiveVillageFilter]);

  const sorted = useMemo(() => sortWaitRecords(filtered, sort), [filtered, sort]);
  const totalPages = Math.max(1, Math.ceil(sorted.length / ELDERLY_PAGE_SIZE));
  const effectivePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => sorted.slice((effectivePage - 1) * ELDERLY_PAGE_SIZE, effectivePage * ELDERLY_PAGE_SIZE),
    [sorted, effectivePage],
  );
  const startIndex = (effectivePage - 1) * ELDERLY_PAGE_SIZE;

  function handleSortClick(column: ElderlySortColumn) {
    if (!sort || sort.column !== column) setSort({ column, direction: 'asc' });
    else if (sort.direction === 'asc') setSort({ column, direction: 'desc' });
    else setSort(null);
  }

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      await new Promise((r) => setTimeout(r, 0));
      const yearPart = budgetYear ? `${budgetYear}_` : '';
      const filename = `elderly_wait_${yearPart}${formatLocalDate()}.xlsx`;
      await downloadExcel(filtered, filename, 'รอคัดกรอง');
    } catch (err) {
      toast.error(`ส่งออกล้มเหลว: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:flex gap-2 sm:gap-3 items-center">
        <div className="relative col-span-2 sm:flex-1">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            autoComplete="off"
            aria-label="ค้นหารายชื่อผู้สูงอายุรอคัดกรอง"
            placeholder="ค้นหาชื่อ, หมู่บ้าน, หน่วยบริการ, อสม.…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10 sm:h-9 text-base sm:text-sm"
          />
        </div>
        {villageOptions.length > 0 && (
          <select
            aria-label="กรองตามหมู่บ้าน"
            value={effectiveVillageFilter}
            onChange={(e) => setVillageFilter(e.target.value)}
            className="col-span-2 sm:col-span-1 h-10 sm:h-9 rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">ทุกหมู่บ้าน ({villageOptions.length} หมู่)</option>
            {villageOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label} ({opt.count.toLocaleString('th-TH')})
              </option>
            ))}
          </select>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={handleExport}
          disabled={exporting || filtered.length === 0}
          className="col-span-1 gap-2 h-10 sm:h-9"
        >
          {exporting ? (
            <Loader2
              className="size-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <Download className="size-4" aria-hidden="true" />
          )}
          <span className="sr-only sm:not-sr-only">{exporting ? 'กำลังส่งออก…' : 'ส่งออก Excel'}</span>
        </Button>
        <span className="col-span-1 text-right sm:text-left text-xs sm:text-sm text-muted-foreground whitespace-nowrap tabular-nums">
          {filtered.length.toLocaleString('th-TH')} ราย
        </span>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table className="min-w-[780px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-12 text-center">#</TableHead>
                <TableHead
                  aria-sort={getAriaSort(sort, 'ชื่อ-นามสกุล')}
                  className="sticky left-0 z-20 bg-card"
                >
                  <button
                    type="button"
                    onClick={() => handleSortClick('ชื่อ-นามสกุล')}
                    className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    ชื่อ-นามสกุล <SortIcon column="ชื่อ-นามสกุล" sort={sort} />
                  </button>
                </TableHead>
                <TableHead>อายุ</TableHead>
                <TableHead>หน่วยบริการ</TableHead>
                <TableHead aria-sort={getAriaSort(sort, 'ตำบล')}>
                  <button
                    type="button"
                    onClick={() => handleSortClick('ตำบล')}
                    className="inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    ตำบล <SortIcon column="ตำบล" sort={sort} />
                  </button>
                </TableHead>
                <TableHead>หมู่ที่ / หมู่บ้าน</TableHead>
                <TableHead>อสม.รับผิดชอบ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginated.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                    ไม่พบข้อมูล
                  </TableCell>
                </TableRow>
              ) : (
                paginated.map((r, i) => {
                  const rawMoo = String(r['หมู่ที่'] ?? '')
                    .replace(/^'+/, '')
                    .trim()
                    .replace(/^0+(?=\d)/, '');
                  const villageName = String(r['ชื่อหมู่บ้าน'] ?? '').trim();
                  const villageText = rawMoo
                    ? villageName
                      ? `หมู่ ${rawMoo} ${villageName}`
                      : `หมู่ ${rawMoo}`
                    : villageName || '—';
                  const unitLabel = r['หน่วยบริการ'] ? formatUnitName(String(r['หน่วยบริการ'])) : '—';

                  return (
                    <TableRow key={`${r['ชื่อ-นามสกุล']}-${r['ตำบล']}-${startIndex + i}`}>
                      <TableCell className="text-center text-muted-foreground text-xs tabular-nums">
                        {(startIndex + i + 1).toLocaleString('th-TH')}
                      </TableCell>
                      <TableCell className="sticky left-0 z-10 bg-card group-hover:bg-muted font-medium">
                        {r['คำนำหน้า']} {r['ชื่อ-นามสกุล']}
                      </TableCell>
                      <TableCell className="tabular-nums">{r['อายุ (ปี)'] ?? '—'}</TableCell>
                      <TableCell
                        className="text-xs max-w-[180px] truncate"
                        title={String(r['หน่วยบริการ'] ?? '')}
                      >
                        {unitLabel}
                      </TableCell>
                      <TableCell>{r['ตำบล']}</TableCell>
                      <TableCell className="text-sm">{villageText}</TableCell>
                      <TableCell className="text-sm">{r['อสม.รับผิดชอบ'] ?? '—'}</TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>

          {sorted.length > ELDERLY_PAGE_SIZE && (
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-0 items-stretch sm:items-center justify-between px-4 py-3 border-t">
              <span className="text-center sm:text-left text-xs sm:text-sm text-muted-foreground tabular-nums">
                {(startIndex + 1).toLocaleString('th-TH')}–
                {Math.min(startIndex + ELDERLY_PAGE_SIZE, sorted.length).toLocaleString('th-TH')}{' '}
                จาก {sorted.length.toLocaleString('th-TH')}
              </span>
              <div className="flex items-center justify-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-10 sm:h-8"
                  aria-label="หน้าก่อนหน้า"
                  onClick={() => setPage(effectivePage - 1)}
                  disabled={effectivePage <= 1}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>
                <span className="text-sm font-medium tabular-nums">
                  {effectivePage} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-10 sm:h-8"
                  aria-label="หน้าถัดไป"
                  onClick={() => setPage(effectivePage + 1)}
                  disabled={effectivePage >= totalPages}
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
