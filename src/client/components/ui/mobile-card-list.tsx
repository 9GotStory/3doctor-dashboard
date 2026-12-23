import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface MobileCardListProps<T> {
  records: T[];
  renderCard: (record: T, absoluteIndex: number) => React.ReactNode;
  /** Stable key extractor — avoids re-mounting cards on filter/sort/paginate. */
  getKey: (record: T, absoluteIndex: number) => React.Key;
  page: number;
  totalPages: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  startIndex: number;
  emptyState?: React.ReactNode;
}

/**
 * MobileCardList — mobile-only (<768px) alternative to wide data tables.
 * Renders each record as a card via renderCard prop, plus a wrapping pagination bar.
 * Shares the same pagination API as table components for drop-in swap.
 */
export function MobileCardList<T>({
  records,
  renderCard,
  getKey,
  page,
  totalPages,
  pageSize,
  total,
  onPageChange,
  startIndex,
  emptyState,
}: MobileCardListProps<T>) {
  return (
    <div className="md:hidden space-y-3">
      <div className="space-y-2">
        {records.length === 0
          ? (emptyState ?? (
              <div className="text-center text-muted-foreground py-8 bg-card border rounded-xl">
                ไม่พบข้อมูล
              </div>
            ))
          : records.map((r, i) => (
              <div
                key={getKey(r, startIndex + i)}
                className="bg-card border rounded-xl p-3 space-y-2"
              >
                {renderCard(r, startIndex + i)}
              </div>
            ))}
      </div>

      {total > pageSize && (
        <div className="flex flex-col gap-2 items-stretch bg-card border rounded-xl px-4 py-3">
          <span className="text-center text-xs text-muted-foreground">
            แสดง {startIndex + 1}–{Math.min(startIndex + pageSize, total)} จาก {total}
          </span>
          <div className="flex items-center justify-center gap-2">
            <Button
              variant="outline"
              size="sm"
              aria-label="หน้าก่อนหน้า"
              className="h-10 sm:h-8"
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <span className="text-sm font-medium min-w-12 text-center tabular-nums">
              {page} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              aria-label="หน้าถัดไป"
              className="h-10 sm:h-8"
              onClick={() => onPageChange(page + 1)}
              disabled={page >= totalPages}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
