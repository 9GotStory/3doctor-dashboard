import { formatCount, keepWords } from '@/features/overview/format';
import { BUTTON } from '@/features/report/list-parts';

/** Under the first rows of a long chart. Nothing when they are all there is. */
export function ShowAll({
  what,
  counter,
  first,
  total,
  showsAll,
  onToggle,
}: {
  /** `หมู่บ้าน` */
  what: string;
  /** Its classifier, `แห่ง`. */
  counter: string;
  first: number;
  total: number;
  showsAll: boolean;
  onToggle: () => void;
}) {
  if (total <= first) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-kram-rule pt-3">
      <p className="text-sm text-kram-soft">
        {keepWords(
          showsAll
            ? `แสดง${what}ทั้ง ${formatCount(total)} ${counter}`
            : `แสดง${what} ${first} ${counter}แรก จากทั้งหมด ${formatCount(total)} ${counter}`,
        )}
      </p>
      <button type="button" className={BUTTON} onClick={onToggle}>
        {showsAll ? `แสดงเฉพาะ ${first} ${counter}แรก` : `แสดง${what}ทั้งหมด`}
      </button>
    </div>
  );
}
