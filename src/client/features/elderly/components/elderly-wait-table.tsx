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
import { filterWaitRecords, sortWaitRecords } from '../utils';
import { downloadExcel } from '@/lib/excel';
import { useMemo, useState } from 'react';

interface Props {
  records: ElderlyWaitRecord[];
  budgetYear?: string;
}

function SortIcon({ column, sort }: { column: ElderlySortColumn; sort: ElderlySort | null }) {
  if (!sort || sort.column !== column)
    return <ChevronsUpDown className="size-3 text-muted-foreground/50" />;
  return sort.direction === 'asc' ? (
    <ChevronUp className="size-3" />
  ) : (
    <ChevronDown className="size-3" />
  );
}

export function ElderlyWaitTable({ records, budgetYear }: Props) {
  // Tambon filter removed — parent (ElderlyDashboard) drives it via the global
  // query. This table only keeps client-side search + sort within the already-
  // filtered records.
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<ElderlySort | null>(null);
  const filterKey = `${search}|${budgetYear ?? ''}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: filterKey,
    page: 1,
  });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ key: filterKey, page: nextPage });
  const [exporting, setExporting] = useState(false);

  const filtered = useMemo(
    () => filterWaitRecords(records, { search, tambon: '' }),
    [records, search],
  );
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
      const filename = `elderly_wait_${yearPart}${new Date().toISOString().slice(0, 10)}.xlsx`;
      await downloadExcel(filtered, filename, 'รอคัดกรอง');
    } catch (err) {
      toast.error(`ส่งออกล้มเหลว: ${err instanceof Error ? err.message : 'ไม่ทราบสาเหตุ'}`);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:flex gap-2 sm:gap-3 items-stretch sm:items-center">
        <div className="relative col-span-2 sm:flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="ค้นหา..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={handleExport}
          disabled={exporting || filtered.length === 0}
          className="gap-2"
        >
          {exporting ? (
            <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
          ) : (
            <Download className="size-4" />
          )}
          <span className="hidden sm:inline">{exporting ? 'กำลังส่งออก...' : 'Excel'}</span>
        </Button>
        <span className="col-span-2 sm:col-span-1 text-center sm:text-left text-xs sm:text-sm text-muted-foreground whitespace-nowrap">
          {filtered.length} ราย
        </span>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table className="min-w-[640px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-12 text-center">#</TableHead>
                <TableHead className="sticky left-0 z-10 bg-card group-hover:bg-muted/50">
                  <button
                    onClick={() => handleSortClick('ชื่อ-นามสกุล')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    ชื่อ-นามสกุล <SortIcon column="ชื่อ-นามสกุล" sort={sort} />
                  </button>
                </TableHead>
                <TableHead>อายุ</TableHead>
                <TableHead>
                  <button
                    onClick={() => handleSortClick('ตำบล')}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    ตำบล <SortIcon column="ตำบล" sort={sort} />
                  </button>
                </TableHead>
                <TableHead>หมู่ที่</TableHead>
                <TableHead>อสม.รับผิดชอบ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginated.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    ไม่พบข้อมูล
                  </TableCell>
                </TableRow>
              ) : (
                paginated.map((r, i) => (
                  <TableRow key={`${r['ชื่อ-นามสกุล']}-${r['ตำบล']}-${startIndex + i}`}>
                    <TableCell className="text-center text-muted-foreground text-xs">
                      {startIndex + i + 1}
                    </TableCell>
                    <TableCell className="sticky left-0 z-10 bg-card group-hover:bg-muted/50 font-medium">
                      {r['คำนำหน้า']} {r['ชื่อ-นามสกุล']}
                    </TableCell>
                    <TableCell>{r['อายุ (ปี)'] ?? '—'}</TableCell>
                    <TableCell>{r['ตำบล']}</TableCell>
                    <TableCell>{r['หมู่ที่'] ?? '—'}</TableCell>
                    <TableCell className="text-sm">{r['อสม.รับผิดชอบ'] ?? '—'}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          {sorted.length > ELDERLY_PAGE_SIZE && (
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-0 items-stretch sm:items-center justify-between px-4 py-3 border-t">
              <span className="text-center sm:text-left text-xs sm:text-sm text-muted-foreground">
                {startIndex + 1}–{Math.min(startIndex + ELDERLY_PAGE_SIZE, sorted.length)} จาก{' '}
                {sorted.length}
              </span>
              <div className="flex items-center justify-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(effectivePage - 1)}
                  disabled={effectivePage <= 1}
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <span className="text-sm font-medium">
                  {effectivePage} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(effectivePage + 1)}
                  disabled={effectivePage >= totalPages}
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
