import { formatCount, keepWords } from '@/features/overview/format';

/** One figure of a list of facts, with what it counts under it. */
export function Fact({ count, unit, children }: { count: number; unit: string; children: string }) {
  return (
    <li>
      <span className="block text-[22px] font-semibold leading-snug">
        {formatCount(count)} {unit}
      </span>
      <span className="text-[15px] text-kram-soft">{keepWords(children)}</span>
    </li>
  );
}
