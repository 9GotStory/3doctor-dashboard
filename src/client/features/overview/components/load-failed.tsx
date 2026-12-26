import type { ReactNode } from 'react';

/** Stands in place of a part of the page that did not load, while the rest keeps working. */
export function LoadFailed({
  isRetrying,
  onRetry,
  children,
}: {
  isRetrying: boolean;
  onRetry: () => unknown;
  children: ReactNode;
}) {
  return (
    <p role="alert" className="px-4 py-6 text-[15px] sm:px-[22px]">
      {children}{' '}
      <button
        type="button"
        aria-disabled={isRetrying}
        onClick={() => {
          if (!isRetrying) onRetry();
        }}
        className="min-h-10 rounded-sm text-kram-fill underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
      >
        {isRetrying ? 'กำลังโหลด…' : 'ลองใหม่'}
      </button>
    </p>
  );
}
