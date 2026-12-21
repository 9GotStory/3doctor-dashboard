import { ChevronUp, ChevronDown, ChevronsUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { MobileCardList } from '@/components/ui/mobile-card-list';
import { useIsMobile } from '@/hooks/use-media-query';
import {
  CARB_STATUSES,
  type CarbRecord,
  type CarbSort,
  type CarbSortColumn,
  CARB_PAGE_SIZE,
} from '../types';
import { isStatusDone } from '../utils';

interface Props {
  records: CarbRecord[];
  sort: CarbSort | null;
  onSortChange: (sort: CarbSort | null) => void;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  total: number;
}

function SortIcon({ column, sort }: { column: CarbSortColumn; sort: CarbSort | null }) {
  if (!sort || sort.column !== column)
    return <ChevronsUpDown className="size-3 text-muted-foreground/50" />;
  return sort.direction === 'asc' ? (
    <ChevronUp className="size-3" />
  ) : (
    <ChevronDown className="size-3" />
  );
}

function StatusChip({ value }: { value: unknown }) {
  if (value == null || value === '')
    return <span className="text-muted-foreground/30 text-sm">—</span>;
  const text = String(value);
  if (isStatusDone(value)) {
    const countMatch = text.match(/\((\d+)\s*คน\)/);
    if (countMatch) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-medium whitespace-nowrap">
          <span className="font-bold">✓</span>
          {countMatch[1]} คน
        </span>
      );
    }
    return (
      <span className="inline-flex items-center justify-center size-5 rounded-full bg-emerald-100 text-emerald-600 text-xs font-bold">
        ✓
      </span>
    );
  }
  return (
    <span
      className="inline-block px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] max-w-[80px] truncate"
      title={text}
    >
      {text}
    </span>
  );
}

export function CarbTable({
  records,
  sort,
  onSortChange,
  page,
  totalPages,
  onPageChange,
  total,
}: Props) {
  const isMobile = useIsMobile();
  function handleSortClick(column: CarbSortColumn) {
    if (!sort || sort.column !== column) onSortChange({ column, direction: 'asc' });
    else if (sort.direction === 'asc') onSortChange({ column, direction: 'desc' });
    else onSortChange(null);
  }
  const startIndex = (page - 1) * CARB_PAGE_SIZE;

  if (isMobile) {
    return (
      <MobileCardList
        records={records}
        renderCard={(record, idx) => <CarbMobileCard record={record} index={idx} />}
        getKey={(r, idx) => `${r['ชื่อ-นามสกุล']}-${r['ตำบล']}-${idx}`}
        page={page}
        totalPages={totalPages}
        pageSize={CARB_PAGE_SIZE}
        total={total}
        onPageChange={onPageChange}
        startIndex={startIndex}
      />
    );
  }

  return (
    <Card>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-12 text-center">#</TableHead>
              <TableHead>
                <button
                  onClick={() => handleSortClick('ชื่อ-นามสกุล')}
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  ชื่อ-นามสกุล <SortIcon column="ชื่อ-นามสกุล" sort={sort} />
                </button>
              </TableHead>
              <TableHead>
                <button
                  onClick={() => handleSortClick('ตำบล')}
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  ตำบล <SortIcon column="ตำบล" sort={sort} />
                </button>
              </TableHead>
              {CARB_STATUSES.map((s) => (
                <TableHead
                  key={s.key}
                  className="text-center text-xs whitespace-nowrap"
                  style={{ minWidth: 80 }}
                >
                  {s.short}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                  ไม่พบข้อมูล
                </TableCell>
              </TableRow>
            ) : (
              records.map((record, i) => (
                <TableRow key={`${record['ชื่อ-นามสกุล']}-${record['ตำบล']}-${startIndex + i}`}>
                  <TableCell className="text-center text-muted-foreground text-xs">
                    {startIndex + i + 1}
                  </TableCell>
                  <TableCell className="font-medium">
                    {record['คำนำหน้า']} {record['ชื่อ-นามสกุล']}
                  </TableCell>
                  <TableCell className="text-sm">{record['ตำบล']}</TableCell>
                  {CARB_STATUSES.map((s) => (
                    <TableCell key={s.key} className="text-center">
                      <StatusChip value={record[s.key]} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        {total > CARB_PAGE_SIZE && (
          <div className="flex items-center justify-between px-4 py-3 border-t">
            <span className="text-sm text-muted-foreground">
              {startIndex + 1}–{Math.min(startIndex + CARB_PAGE_SIZE, total)} จาก {total}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onPageChange(page - 1)}
                disabled={page <= 1}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <span className="text-sm font-medium">
                {page} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onPageChange(page + 1)}
                disabled={page >= totalPages}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function CarbMobileCard({ record, index }: { record: CarbRecord; index: number }) {
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium truncate">
            {record['คำนำหน้า']} {record['ชื่อ-นามสกุล']}
          </div>
          <div className="text-xs text-muted-foreground">{record['ตำบล']}</div>
        </div>
        <span className="text-xs text-muted-foreground/50 shrink-0">#{index + 1}</span>
      </div>
      <div className="flex flex-wrap gap-1.5 pt-1">
        {CARB_STATUSES.map((s) => (
          <div key={s.key} className="flex items-center gap-1">
            <span className="text-[10px] text-muted-foreground">{s.short}</span>
            <StatusChip value={record[s.key]} />
          </div>
        ))}
      </div>
    </>
  );
}
