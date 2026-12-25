import { padStart } from '@/features/overview/format';

/** Width of a report tab's content. */
export const REPORT_CONTENT = 'mx-auto max-w-[1240px] px-3.5 sm:px-6';

/** `label` follows `กำลังโหลด`. */
export function ReportSkeleton({ label }: { label: string }) {
  return (
    <div role="status">
      <span className="sr-only">กำลังโหลด{padStart(label)}…</span>
      <div className="bg-kram">
        <div className={`${REPORT_CONTENT} space-y-4 pb-7 pt-8 motion-safe:animate-pulse`}>
          <div className="h-7 w-2/5 rounded-lg bg-kram-line" />
          <div className="h-10 w-4/5 rounded-lg bg-kram-line" />
          <div className="h-[240px] rounded-xl bg-kram-line/50" />
        </div>
      </div>
      <div className={`${REPORT_CONTENT} pt-8`}>
        <div className="h-80 rounded-xl border border-kram-rule bg-white" />
      </div>
    </div>
  );
}

export function ReportError({ message, onRetry }: { message: string; onRetry: () => unknown }) {
  return (
    <div className={`${REPORT_CONTENT} pt-8`}>
      <div
        role="alert"
        className="rounded-xl border border-kram-rule bg-white px-5 py-9 text-center text-kram-ink"
      >
        <p>{message}</p>
        <button
          type="button"
          onClick={() => onRetry()}
          className="mt-3 min-h-10 rounded-lg bg-kram-fill px-4 font-semibold text-white hover:bg-kram focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
        >
          ลองใหม่
        </button>
      </div>
    </div>
  );
}

/**
 * Says that the figures on the page still belong to the area or year chosen before. Keep it outside
 * the `aria-busy` element: screen readers may hold back what is inside.
 */
export function ReloadingNotice({ active }: { active: boolean }) {
  return (
    <p
      role="status"
      className={
        active
          ? 'fixed bottom-4 left-1/2 z-30 font-looped -translate-x-1/2 rounded-full bg-kram-ink px-4 py-2 text-[15px] text-white shadow-lg'
          : 'sr-only'
      }
    >
      {active && 'กำลังโหลดข้อมูล…'}
    </p>
  );
}
