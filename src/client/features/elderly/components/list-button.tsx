import { formatCount, keepWords } from '@/features/overview/format';

/** Opens the list of the people that a figure counts. */
export function ListButton({
  people,
  who,
  onClick,
}: {
  people: number;
  /** `ผู้ที่…` */
  who: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-10 w-full rounded-lg border border-kram-control bg-white px-4 py-2 text-[15px] hover:border-kram-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kram-fill sm:w-auto"
    >
      {keepWords(`ดูรายชื่อ${who}`)}{' '}
      <span className="whitespace-nowrap font-semibold">{formatCount(people)} คน</span>
    </button>
  );
}
