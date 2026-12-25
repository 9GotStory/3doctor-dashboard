import { isStatusDone } from '@shared/index';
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
import { Badge } from '@/components/ui/badge';
import { MobileCardList } from '@/components/ui/mobile-card-list';
import { useIsMobile } from '@/hooks/use-media-query';
import { NCDS_STATUSES, type NcdsRecord, type NcdsSort, type NcdsSortColumn } from '../types';

interface Props {
  records: NcdsRecord[];
  sort: NcdsSort | null;
  onSortChange: (sort: NcdsSort | null) => void;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  total: number;
  pageSize: number;
}

function SortIcon({ column, sort }: { column: NcdsSortColumn; sort: NcdsSort | null }) {
  if (!sort || sort.column !== column)
    return <ChevronsUpDown className="size-3 text-muted-foreground/50" />;
  return sort.direction === 'asc' ? (
    <ChevronUp className="size-3" />
  ) : (
    <ChevronDown className="size-3" />
  );
}

function StatusChip({ value }: { value: unknown }) {
  if (value == null || value === '') {
    return <span className="text-muted-foreground/30 text-sm">—</span>;
  }

  const text = String(value);

  if (isStatusDone(value)) {
    // Extract count from "(N คน)" pattern — e.g. "ดำเนินการสำเร็จ (3 คน)"
    const countMatch = text.match(/\((\d+)\s*คน\)/);
    if (countMatch) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-medium whitespace-nowrap">
          <span className="font-bold">✓</span>
          {countMatch[1]} คน
        </span>
      );
    }
    // Plain "ดำเนินการสำเร็จ" without count
    return (
      <span className="inline-flex items-center justify-center size-5 rounded-full bg-emerald-100 text-emerald-600 text-xs font-bold">
        ✓
      </span>
    );
  }

  // Non-done value: amber badge with text (truncated if long)
  return (
    <Badge
      variant="secondary"
      className="bg-amber-50 text-amber-700 hover:bg-amber-50 text-[10px] max-w-[80px] truncate"
      title={text}
    >
      {text}
    </Badge>
  );
}

export function NcdsTable({
  records,
  sort,
  onSortChange,
  page,
  totalPages,
  onPageChange,
  total,
  pageSize,
}: Props) {
  const isMobile = useIsMobile();
  function handleSortClick(column: NcdsSortColumn) {
    if (!sort || sort.column !== column) {
      onSortChange({ column, direction: 'asc' });
    } else if (sort.direction === 'asc') {
      onSortChange({ column, direction: 'desc' });
    } else {
      onSortChange(null);
    }
  }

  const startIndex = (page - 1) * pageSize;

  if (isMobile) {
    return (
      <MobileCardList
        records={records}
        renderCard={(record, idx) => <NcdsMobileCard record={record} index={idx} />}
        getKey={(r, idx) => `${r['ชื่อ-นามสกุล']}-${r['ตำบล']}-${idx}`}
        page={page}
        totalPages={totalPages}
        pageSize={pageSize}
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
                  ชื่อ-นามสกุล
                  <SortIcon column="ชื่อ-นามสกุล" sort={sort} />
                </button>
              </TableHead>
              <TableHead>
                <button
                  onClick={() => handleSortClick('ตำบล')}
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  ตำบล
                  <SortIcon column="ตำบล" sort={sort} />
                </button>
              </TableHead>
              {NCDS_STATUSES.map((s) => (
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
                <TableCell colSpan={9} className="text-center text-muted-foreground py-8">
                  ไม่พบข้อมูลที่ตรงกับเงื่อนไข
                </TableCell>
              </TableRow>
            ) : (
              records.map((record, i) => (
                <TableRow key={`${record['ชื่อ-นามสกุล']}-${record['ตำบล']}-${i}`}>
                  <TableCell className="text-center text-muted-foreground text-xs">
                    {startIndex + i + 1}
                  </TableCell>
                  <TableCell className="font-medium">
                    {record['คำนำหน้า']} {record['ชื่อ-นามสกุล']}
                  </TableCell>
                  <TableCell className="text-sm">{record['ตำบล']}</TableCell>
                  {NCDS_STATUSES.map((s) => (
                    <TableCell key={s.key} className="text-center">
                      <StatusChip value={record[s.key]} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>

        {total > pageSize && (
          <div className="flex items-center justify-between px-4 py-3 border-t">
            <span className="text-sm text-muted-foreground">
              แสดง {startIndex + 1}–{Math.min(startIndex + pageSize, total)} จาก {total}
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

function NcdsMobileCard({ record, index }: { record: NcdsRecord; index: number }) {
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
        {NCDS_STATUSES.map((s) => (
          <div key={s.key} className="flex items-center gap-1">
            <span className="text-[10px] text-muted-foreground">{s.short}</span>
            <StatusChip value={record[s.key]} />
          </div>
        ))}
      </div>
    </>
  );
}
