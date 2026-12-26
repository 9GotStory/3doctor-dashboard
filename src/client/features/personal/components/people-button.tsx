import { formatCount, keepWords } from '@/features/overview/format';
import { BUTTON } from '@/features/report/list-parts';

/** Opens the list of the people that a figure counts: short on the page, in full for screen readers after the visible text. */
export function PeopleButton({
  people,
  label,
  who,
  onClick,
}: {
  people: number;
  /** What stands beside the count, `อยู่คนเดียว`. */
  label: string;
  /** Who is on the list, `ผู้ที่…`. */
  who: string;
  onClick: () => void;
}) {
  const count = `${formatCount(people)} คน`;
  return (
    <button
      type="button"
      aria-label={`${label} ${count} รายชื่อ${who}`}
      onClick={onClick}
      className={BUTTON}
    >
      {keepWords(label)} <span className="font-semibold">{count}</span>
    </button>
  );
}
