import { PRIMARY_BUTTON } from '@/features/report/list-parts';

/** `label` follows `กำลังโหลด`. */
export function ListLoading({ label }: { label: string }) {
  return (
    <p role="status" className="py-12 text-center text-kram-soft">
      กำลังโหลด{label}…
    </p>
  );
}

export function ListError({ label, onRetry }: { label: string; onRetry: () => void }) {
  return (
    <div role="alert" className="py-9 text-center">
      <p>โหลด{label}ไม่สำเร็จ</p>
      <button type="button" onClick={onRetry} className={`${PRIMARY_BUTTON} mt-3`}>
        ลองใหม่
      </button>
    </div>
  );
}

/** One line, on a light or a dark ground. */
export function RetryNote({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <p role="alert">
      {message}{' '}
      <button
        type="button"
        onClick={onRetry}
        className="min-h-10 rounded-sm px-1 font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-current"
      >
        ลองใหม่
      </button>
    </p>
  );
}
