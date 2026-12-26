import type { ReactNode } from 'react';
import { RetryButton } from '@/features/report/care-notice';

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
      {children} <RetryButton isRetrying={isRetrying} onRetry={onRetry} />
    </p>
  );
}
