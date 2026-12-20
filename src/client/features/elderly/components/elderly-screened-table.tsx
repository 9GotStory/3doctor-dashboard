import { Search, Download, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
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
import { Skeleton } from '@/components/ui/card-skeleton';
import { useQuery } from '@tanstack/react-query';
import { elderlyScreenedQueryOptions } from '../queries';
import { downloadExcel } from '@/lib/excel';
import { useState } from 'react';
import { api } from '@/lib/api';

// Stable empty array ref — keeps filter recomputation predictable.
const EMPTY_RECORDS: Array<{
  prefix: string;
  name: string;
  birth: string;
  tambon: string;
  screener: string;
}> = [];

interface Props {
  active: boolean;
  /** Tambon filter from parent (global dashboard filter). Drives the query. */
  tambon: string;
  /** Selected Thai fiscal year from global dashboard filter. */
  budgetYear?: string;
}

export function ElderlyScreenedTable({ active, tambon, budgetYear }: Props) {
  // Tambon filter removed from local state — parent (ElderlyDashboard) owns it.
  // Reset page to 1 when the parent tambon or budgetYear changes (new filter = new dataset).
  const [resultFilter, setResultFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const filterKey = `${tambon}|${budgetYear ?? ''}|${resultFilter}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: filterKey,
    page: 1,
  });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ key: filterKey, page: nextPage });
  const [exporting, setExporting] = useState(false);

  const { data, isLoading, isFetching, isPlaceholderData } = useQuery({
    ...elderlyScreenedQueryOptions(page, tambon, resultFilter, budgetYear),
    enabled: active,
  });

  // Client-side search within current page
  // Stable EMPTY_RECORDS ref keeps filter recomputation predictable.
  const records = (data?.records ?? EMPTY_RECORDS).filter((r) => {
    if (!searchInput.trim()) return true;
    const q = searchInput.trim().toLowerCase();
    return Object.values(r).some((v) => v != null && String(v).toLowerCase().includes(q));
  });

  const totalPages = data?.pages ?? 1;

  function handleResultChange(v: string) {
    setResultFilter(v);
    setPage(1);
  }

  async function handleExport() {
    setExporting(true);
    try {
      const allRecords = [];
      let p = 1;
      let tp = 1;
      while (p <= tp) {
        const res = await api.getElderlyScreened(p, tambon, resultFilter, budgetYear);
        if (res.error) throw new Error(res.error);
        allRecords.push(...(Array.isArray(res.records) ? res.records : []));
        tp = res.pages;
        p++;
      }
      // Map to Thai-header objects so Excel columns are labeled correctly
      const thaiRecords = allRecords.map((r) => ({
        คำนำหน้า: r.prefix,
        'ชื่อ-นามสกุล': r.name,
        'ปีเกิด (พ.ศ.)': r.birth,
        ตำบล: r.tambon,
        ผู้คัดกรอง: r.screener,
      }));
      const yearPart = budgetYear ? `${budgetYear}_` : '';
      const filename = `elderly_screened_${yearPart}${new Date().toISOString().slice(0, 10)}.xlsx`;
      await downloadExcel(thaiRecords, filename, 'คัดกรองแล้ว');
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
            placeholder="ค้นหาในหน้านี้..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9"
          />
        </div>
        <select
          value={resultFilter}
          onChange={(e) => handleResultChange(e.target.value)}
          className="h-10 sm:h-9 w-full sm:w-auto rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs"
        >
          <option value="">ทุกสถานะ</option>
          <option value="ปกติ">ปกติ</option>
          <option value="เสี่ยง">เสี่ยง</option>
        </select>
        <Button
          variant="outline"
          size="sm"
          onClick={handleExport}
          disabled={exporting || !data?.total || Boolean(data?.error)}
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
          {data?.total ?? 0} ราย
        </span>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table className="min-w-[640px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-12 text-center">#</TableHead>
                <TableHead className="sticky left-0 z-10 bg-card group-hover:bg-muted/50">
                  ชื่อ-นามสกุล
                </TableHead>
                <TableHead>ปีเกิด (พ.ศ.)</TableHead>
                <TableHead>ตำบล</TableHead>
                <TableHead>ผู้คัดกรอง</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={5}>
                      <Skeleton className="h-8 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : records.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                    ไม่พบข้อมูล
                  </TableCell>
                </TableRow>
              ) : (
                records.map((r, i) => (
                  <TableRow key={`${r.name}-${r.tambon}-${(page - 1) * 50 + i}`}>
                    <TableCell className="text-center text-muted-foreground text-xs">
                      {(page - 1) * 50 + i + 1}
                    </TableCell>
                    <TableCell className="sticky left-0 z-10 bg-card group-hover:bg-muted/50 font-medium">
                      {r.prefix} {r.name}
                    </TableCell>
                    <TableCell>{r.birth}</TableCell>
                    <TableCell>{r.tambon}</TableCell>
                    <TableCell className="text-sm">{r.screener}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-0 items-stretch sm:items-center justify-between px-4 py-3 border-t">
              <span className="text-center sm:text-left text-xs sm:text-sm text-muted-foreground">
                หน้า {page} / {totalPages}
                {isFetching && !isLoading && (
                  <Loader2 className="inline ml-2 size-3 animate-spin motion-reduce:animate-none" />
                )}
              </span>
              <div className="flex items-center justify-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(Math.max(1, page - 1))}
                  disabled={page <= 1}
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(page + 1)}
                  disabled={isPlaceholderData || page >= totalPages}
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
