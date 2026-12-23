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
import { downloadExcel, formatLocalDate } from '@/lib/excel';
import { formatUnitName } from '@/lib/unit';
import { useState } from 'react';
import { api } from '@/lib/api';
import type { ElderlyScreenedRecord } from '../types';

const EMPTY_RECORDS: ElderlyScreenedRecord[] = [];
const EMPTY_STRING_ARRAY: string[] = [];

interface Props {
  active: boolean;
  /** Tambon filter(s) from parent global dashboard filter. */
  tambons?: string[];
  /** Legacy single-tambon prop preserved for test compatibility. */
  tambon?: string;
  /** Unit filter(s) from parent global dashboard filter. */
  units?: string[];
  /** Selected Thai fiscal year from global dashboard filter. */
  budgetYear?: string;
}

export function ElderlyScreenedTable({
  active,
  tambons,
  tambon = '',
  units = EMPTY_STRING_ARRAY,
  budgetYear,
}: Props) {
  const effectiveTambons = tambons ?? (tambon ? [tambon] : EMPTY_STRING_ARRAY);
  const [resultFilter, setResultFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const filterKey = `${effectiveTambons.join(',')}|${units.join(',')}|${budgetYear ?? ''}|${resultFilter}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: filterKey,
    page: 1,
  });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ key: filterKey, page: nextPage });
  const [exporting, setExporting] = useState(false);

  const { data, error, isLoading, isFetching, isPlaceholderData } = useQuery({
    ...elderlyScreenedQueryOptions(page, effectiveTambons, resultFilter, budgetYear, units),
    enabled: active,
  });

  const errorMessage =
    data?.error ??
    (error instanceof Error ? error.message : error ? 'ไม่สามารถโหลดรายชื่อผู้สูงอายุที่คัดกรองแล้วได้' : null);

  const records = (data?.records ?? EMPTY_RECORDS).filter((r) => {
    if (!searchInput.trim()) return true;
    const q = searchInput.trim().toLowerCase();
    const shortUnit = r.unitName ? formatUnitName(r.unitName).toLowerCase() : '';
    if (shortUnit.includes(q)) return true;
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
      const allRecords: ElderlyScreenedRecord[] = [];
      let p = 1;
      let tp = 1;
      while (p <= tp) {
        const res = await api.getElderlyScreened(
          p,
          effectiveTambons.length > 0 ? effectiveTambons : '',
          resultFilter,
          budgetYear,
          units.length > 0 ? units : undefined,
        );
        if (res.error) throw new Error(res.error);
        allRecords.push(...(Array.isArray(res.records) ? res.records : []));
        tp = res.pages;
        p++;
      }
      const thaiRecords = allRecords.map((r) => ({
        คำนำหน้า: r.prefix,
        'ชื่อ-นามสกุล': r.name,
        'ปีเกิด (พ.ศ.)': r.birth,
        หน่วยบริการ: r.unitName ?? 'ยังไม่ระบุหน่วยบริการ',
        ตำบล: r.tambon,
        ผู้คัดกรอง: r.screener,
      }));
      const yearPart = budgetYear ? `${budgetYear}_` : '';
      const filename = `elderly_screened_${yearPart}${formatLocalDate()}.xlsx`;
      await downloadExcel(thaiRecords, filename, 'คัดกรองแล้ว');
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
            aria-label="ค้นหารายชื่อผู้สูงอายุที่คัดกรองแล้วในหน้านี้"
            placeholder="ค้นหาในหน้านี้…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9 h-10 sm:h-9 text-base sm:text-sm"
          />
        </div>
        <select
          aria-label="กรองตามผลคัดกรอง"
          value={resultFilter}
          onChange={(e) => handleResultChange(e.target.value)}
          className="col-span-2 sm:col-span-1 h-10 sm:h-9 w-full sm:w-auto rounded-md border border-input bg-background px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">ทุกสถานะ</option>
          <option value="ปกติ">ปกติ</option>
          <option value="เสี่ยง">เสี่ยง</option>
        </select>
        <Button
          variant="outline"
          size="sm"
          onClick={handleExport}
          disabled={exporting || !data?.total || Boolean(errorMessage)}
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
          {(data?.total ?? 0).toLocaleString('th-TH')} ราย
        </span>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table className="min-w-[740px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-12 text-center">#</TableHead>
                <TableHead className="sticky left-0 z-20 bg-card">ชื่อ-นามสกุล</TableHead>
                <TableHead>ปีเกิด (พ.ศ.)</TableHead>
                <TableHead>หน่วยบริการ</TableHead>
                <TableHead>ตำบล</TableHead>
                <TableHead>ผู้คัดกรอง</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={6}>
                      <Skeleton className="h-8 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : errorMessage ? (
                <TableRow>
                  <TableCell colSpan={6} role="alert" className="text-center text-destructive py-8">
                    {errorMessage}
                  </TableCell>
                </TableRow>
              ) : records.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    ไม่พบข้อมูล
                  </TableCell>
                </TableRow>
              ) : (
                records.map((r, i) => (
                  <TableRow key={`${r.name}-${r.tambon}-${(page - 1) * 50 + i}`}>
                    <TableCell className="text-center text-muted-foreground text-xs tabular-nums">
                      {((page - 1) * 50 + i + 1).toLocaleString('th-TH')}
                    </TableCell>
                    <TableCell className="sticky left-0 z-10 bg-card group-hover:bg-muted font-medium">
                      {r.prefix} {r.name}
                    </TableCell>
                    <TableCell className="tabular-nums">{r.birth}</TableCell>
                    <TableCell
                      className="text-xs max-w-[180px] truncate"
                      title={r.unitName ?? 'ยังไม่ระบุหน่วยบริการ'}
                    >
                      {r.unitName && r.unitCode ? formatUnitName(r.unitName) : (r.unitName ?? '—')}
                    </TableCell>
                    <TableCell>{r.tambon}</TableCell>
                    <TableCell className="text-sm">{r.screener}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-0 items-stretch sm:items-center justify-between px-4 py-3 border-t">
              <span className="text-center sm:text-left text-xs sm:text-sm text-muted-foreground tabular-nums">
                หน้า {page.toLocaleString('th-TH')} / {totalPages.toLocaleString('th-TH')}
                {isFetching && !isLoading && (
                  <Loader2
                    className="inline ml-2 size-3 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
              </span>
              <div className="flex items-center justify-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-10 sm:h-8"
                  aria-label="หน้าก่อนหน้า"
                  onClick={() => setPage(Math.max(1, page - 1))}
                  disabled={page <= 1}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-10 sm:h-8"
                  aria-label="หน้าถัดไป"
                  onClick={() => setPage(page + 1)}
                  disabled={isPlaceholderData || page >= totalPages}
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
