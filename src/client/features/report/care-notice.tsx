import { useLayoutEffect, useRef } from 'react';

const TEXT = {
  empty: 'ฐานข้อมูล อสม. ยังไม่มีข้อมูลของพื้นที่นี้',
  failed: 'โหลดฐานข้อมูล อสม. ไม่สำเร็จ',
} as const;

/** Tries again, and leaves the focus on the section around it when the content takes its place. */
export function RetryButton({
  isRetrying,
  onRetry,
}: {
  isRetrying: boolean;
  onRetry: () => unknown;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = ref.current;
    const section = button?.closest('section');
    return () => {
      if (button && document.activeElement === button) section?.focus();
    };
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      aria-disabled={isRetrying}
      onClick={() => {
        if (!isRetrying) onRetry();
      }}
      className="min-h-10 rounded-sm text-kram-fill underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill"
    >
      {isRetrying ? 'กำลังโหลด…' : 'ลองใหม่'}
    </button>
  );
}

/** Stands where figures from ฐานข้อมูล อสม. would be, so that missing data never reads as zero. */
export function CareNotice({
  problem,
  isRetrying = false,
  onRetry,
}: {
  problem: keyof typeof TEXT;
  isRetrying?: boolean;
  /** For `failed`. */
  onRetry?: () => unknown;
}) {
  return (
    <p className="py-2 text-[15px] text-kram-soft">
      {TEXT[problem]} {onRetry && <RetryButton isRetrying={isRetrying} onRetry={onRetry} />}
    </p>
  );
}
