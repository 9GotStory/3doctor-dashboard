import { useLayoutEffect, useRef } from 'react';

const TEXT = {
  empty: 'ฐานข้อมูล อสม. ยังไม่มีข้อมูลของพื้นที่นี้ จึงยังแสดงส่วนนี้ไม่ได้',
  failed: 'โหลดฐานข้อมูล อสม. ไม่สำเร็จ',
  unmatched: 'ยังจับคู่ อสม. ของพื้นที่นี้กับฐานข้อมูล อสม. ไม่ได้ จึงยังแสดงส่วนนี้ไม่ได้',
  incomplete: 'ข้อมูลไม่พอให้เทียบกับผู้ที่อยู่ในความดูแล',
} as const;

function RetryButton({ isRetrying, onRetry }: { isRetrying: boolean; onRetry: () => unknown }) {
  const ref = useRef<HTMLButtonElement>(null);
  // The figures replace this button, so its focus moves to the section around it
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
