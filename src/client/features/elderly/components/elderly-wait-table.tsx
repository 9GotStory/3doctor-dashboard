import { useEffect, useState, type RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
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
import { Skeleton } from '@/components/ui/card-skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { api } from '@/lib/api';
import { downloadExcel, formatLocalDate } from '@/lib/excel';
import { formatUnitName } from '@/lib/unit';
import type { ElderlyWaitRecord, ElderlySort, ElderlySortColumn } from '../types';
import { ELDERLY_PAGE_SIZE } from '../types';
import { elderlyWaitQueryOptions } from '../queries';

const EMPTY_STRINGS: string[] = [];

interface Props {
  active: boolean;
  tambons: string[];
  units?: string[];
  budgetYear?: string;
  /** Controlled village filter (`${tambon}|${villageNo}`) when drilled down from Action Plan. */
  villageFilter?: string;
  onVillageFilterChange?: (villageKey: string) => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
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

function toApiSortParam(sort: ElderlySort | null): string {
  if (!sort) return '';
  if (sort.column === 'ชื่อ-นามสกุล') {
    return sort.direction === 'asc' ? 'name_asc' : 'name_desc';
  }
  return sort.direction === 'asc' ? 'tambon_asc' : 'tambon_desc';
}

export function ElderlyWaitTable({
  active,
  tambons,
  units = EMPTY_STRINGS,
  budgetYear,
  villageFilter: controlledVillage,
  onVillageFilterChange,
  searchInputRef,
}: Props) {
  const scopeKey = `${budgetYear ?? ''}|${tambons.join(',')}|${units.join(',')}`;
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [localVillageState, setLocalVillageState] = useState<{ key: string; village: string }>({
    key: scopeKey,
    village: '',
  });
  const [sort, setSort] = useState<ElderlySort | null>(null);
  const [exporting, setExporting] = useState(false);

  const localVillage = localVillageState.key === scopeKey ? localVillageState.village : '';
  const villageFilter = controlledVillage !== undefined ? controlledVillage : localVillage;
  const setVillageFilter = (next: string) => {
    if (onVillageFilterChange) onVillageFilterChange(next);
    else setLocalVillageState({ key: scopeKey, village: next });
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const sortParam = toApiSortParam(sort);
  const filterKey = `${scopeKey}|${villageFilter}|${debouncedSearch}|${sortParam}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: filterKey,
    page: 1,
  });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (nextPage: number) => setPageState({ key: filterKey, page: nextPage });

  const { data, error, isLoading, isFetching, isPlaceholderData } = useQuery({
    ...elderlyWaitQueryOptions({
      page,
      tambons,
      units,
      village: villageFilter,
      search: debouncedSearch,
      sort: sortParam,
      budgetYear,
    }),
    enabled: active,
  });

  const errorMessage =
    data?.error ??
    (error instanceof Error ? error.message : error ? 'ไม่สามารถโหลดรายชื่อผู้สูงอายุรอคัดกรองได้' : null);

  const records = (data?.records ?? []) as ElderlyWaitRecord[];
  const villageOptions = data?.villages ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.pages ?? 1;
  const displayPage = !isPlaceholderData && data?.page ? data.page : page;
  const startIndex = (displayPage - 1) * ELDERLY_PAGE_SIZE;
  const hasSelectedVillageInOptions = villageOptions.some((opt) => opt.key === villageFilter);

  function handleSortClick(column: ElderlySortColumn) {
    if (!sort || sort.column !== column) setSort({ column, direction: 'asc' });
    else if (sort.direction === 'asc') setSort({ column, direction: 'desc' });
    else setSort(null);
  }

  async function handleExport() {
    if (exporting || total === 0) return;
    setExporting(true);
    try {
      const allRecords: Record<string, unknown>[] = [];
      let p = 1;
      let tp = 1;
      while (p <= tp) {
        const res = await api.getElderlyWait({
          page: p,
          tambons: tambons.length > 0 ? tambons : undefined,
          units: units.length > 0 ? units : undefined,
          village: villageFilter || undefined,
          search: debouncedSearch || undefined,
          sort: sortParam || undefined,
          budgetYear,
        });
        if (res.error) throw new Error(res.error);
        allRecords.push(...(Array.isArray(res.records) ? res.records : []));
        tp = res.pages;
        p++;
      }
      if (allRecords.length === 0) {
        toast.info('ไม่พบข้อมูลสำหรับส่งออก');
        return;
      }
      const yearPart = budgetYear ? `${budgetYear}_` : '';
      const filename = `elderly_wait_${yearPart}${formatLocalDate()}.xlsx`;
      await downloadExcel(allRecords, filename, 'รอคัดกรอง');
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
            ref={searchInputRef}
            name="elderly-wait-search"
            type="search"
            autoComplete="off"
            aria-label="ค้นหารายชื่อผู้สูงอายุรอคัดกรอง"
            placeholder="ค้นหาชื่อ, หมู่บ้าน, หน่วยบริการ, อสม.…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9 h-10 sm:h-9 text-base sm:text-sm"
          />
        </div>
        {(villageOptions.length > 0 || Boolean(villageFilter)) && (
          <select
            aria-label="กรองตามหมู่บ้าน"
            value={villageFilter}
            onChange={(e) => setVillageFilter(e.target.value)}
            className="col-span-2 sm:col-span-1 w-full sm:w-auto sm:max-w-[240px] h-10 sm:h-9 rounded-md border border-input bg-background text-foreground px-3 text-base sm:text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">ทุกหมู่บ้าน ({villageOptions.length} หมู่)</option>
            {villageFilter && !hasSelectedVillageInOptions && (
              <option value={villageFilter}>หมู่บ้านที่เลือก ({villageFilter})</option>
            )}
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
          aria-busy={exporting}
          onClick={handleExport}
          disabled={exporting || total === 0 || Boolean(errorMessage)}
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
        <span
          aria-live="polite"
          className="col-span-1 text-right sm:text-left text-xs sm:text-sm text-muted-foreground whitespace-nowrap tabular-nums inline-flex items-center justify-end sm:justify-start gap-1.5"
        >
          {isFetching && !isLoading && (
            <Loader2
              className="size-3.5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          <span>{total.toLocaleString('th-TH')} ราย</span>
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
                  className="sticky left-0 z-20 bg-card border-r"
                >
                  <button
                    type="button"
                    onClick={() => handleSortClick('ชื่อ-นามสกุล')}
                    className="inline-flex items-center gap-1 min-h-10 sm:min-h-0 px-1.5 -mx-1.5 py-2 sm:py-1 rounded-sm hover:bg-muted/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                    className="inline-flex items-center gap-1 min-h-10 sm:min-h-0 px-1.5 -mx-1.5 py-2 sm:py-1 rounded-sm hover:bg-muted/60 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    ตำบล <SortIcon column="ตำบล" sort={sort} />
                  </button>
                </TableHead>
                <TableHead>หมู่ที่ / หมู่บ้าน</TableHead>
                <TableHead>อสม.รับผิดชอบ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody
              className={
                isPlaceholderData
                  ? 'opacity-60 transition-opacity motion-reduce:transition-none'
                  : undefined
              }
            >
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={7}>
                      <Skeleton className="h-8 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : errorMessage ? (
                <TableRow>
                  <TableCell colSpan={7}>
                    <div role="alert" className="text-center text-destructive py-8">
                      {errorMessage}
                    </div>
                  </TableCell>
                </TableRow>
              ) : records.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                    ไม่พบข้อมูล
                  </TableCell>
                </TableRow>
              ) : (
                records.map((r, i) => {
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
                  const fullNameDisplay = [r['คำนำหน้า'], r['ชื่อ-นามสกุล']]
                    .map((p) => String(p ?? '').trim())
                    .filter(Boolean)
                    .join(' ');
                  const ageText = String(r['อายุ (ปี)'] ?? '').trim() || '—';
                  const tambonText = String(r['ตำบล'] ?? '').trim() || '—';
                  const osmText = String(r['อสม.รับผิดชอบ'] ?? '').trim() || '—';

                  return (
                    <TableRow
                      key={`${r['ชื่อ-นามสกุล']}-${r['ตำบล']}-${startIndex + i}`}
                      className="group hover:bg-muted"
                    >
                      <TableCell className="text-center text-muted-foreground text-xs tabular-nums">
                        {(startIndex + i + 1).toLocaleString('th-TH')}
                      </TableCell>
                      <TableCell className="sticky left-0 z-10 bg-card border-r group-hover:bg-muted font-medium">
                        {fullNameDisplay || '—'}
                      </TableCell>
                      <TableCell className="tabular-nums">{ageText}</TableCell>
                      <TableCell
                        className="text-xs max-w-[180px] truncate"
                        title={String(r['หน่วยบริการ'] ?? '')}
                      >
                        {unitLabel}
                      </TableCell>
                      <TableCell>{tambonText}</TableCell>
                      <TableCell className="text-sm max-w-[180px] truncate" title={villageText}>
                        {villageText}
                      </TableCell>
                      <TableCell className="text-sm max-w-[180px] truncate" title={osmText}>
                        {osmText}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>

          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-0 items-stretch sm:items-center justify-between px-4 py-3 border-t">
              <span
                aria-live="polite"
                className="text-center sm:text-left text-xs sm:text-sm text-muted-foreground tabular-nums"
              >
                หน้า {displayPage.toLocaleString('th-TH')} / {totalPages.toLocaleString('th-TH')}
              </span>
              <div className="flex items-center justify-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-10 min-w-10 sm:h-8 sm:min-w-8"
                  aria-label="หน้าก่อนหน้า"
                  onClick={() => setPage(Math.max(1, displayPage - 1))}
                  disabled={displayPage <= 1}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-10 min-w-10 sm:h-8 sm:min-w-8"
                  aria-label="หน้าถัดไป"
                  onClick={() => setPage(displayPage + 1)}
                  disabled={isPlaceholderData || displayPage >= totalPages}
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
