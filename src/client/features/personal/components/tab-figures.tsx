import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { keepWords } from '@/features/overview/format';

const FRAME = 'rounded-xl border border-kram-rule bg-white px-5 py-9 text-center';

/** The figures of one tab, or why there are none yet. */
export function TabFigures<T>({
  query: { data, isLoading, error, refetch },
  name,
  isEmpty,
  children,
}: {
  query: UseQueryResult<T>;
  /** Of the tab, for the text while it loads. */
  name: string;
  isEmpty: (data: T) => boolean;
  children: (data: T) => ReactNode;
}) {
  if (isLoading) {
    return (
      <div role="status" className="space-y-4 motion-safe:animate-pulse">
        <span className="sr-only">กำลังโหลดข้อมูล{name}…</span>
        <div className="h-8 w-3/5 rounded-lg bg-kram-track" />
        <div className="h-80 rounded-xl border border-kram-rule bg-white" />
        <div className="h-80 rounded-xl border border-kram-rule bg-white" />
      </div>
    );
  }
  // A failed retry keeps the figures already on the page
  if (!data) {
    return (
      <div role="alert" className={FRAME}>
        <p>{error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ'}</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 min-h-10 rounded-lg bg-kram-fill px-4 font-semibold text-white hover:bg-kram focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
        >
          ลองใหม่
        </button>
      </div>
    );
  }
  if (isEmpty(data)) {
    return (
      <p className={FRAME}>
        {keepWords('ยังไม่มีรายละเอียดของประชากรในทะเบียน ตัวเลขจะแสดงหลังจากระบบดึงรายละเอียดแล้ว')}
      </p>
    );
  }
  return <div className="space-y-9">{children(data)}</div>;
}
