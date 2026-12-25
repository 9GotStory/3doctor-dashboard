import { keepWords } from '@/features/overview/format';
import type { CareComparison } from '../care';

/** Four kinds of work, each against the people in care whom it is for. */
export function CareComparisons({ comparisons }: { comparisons: readonly CareComparison[] }) {
  return (
    <div className="@container">
      <ul className="mt-3 grid gap-x-8 gap-y-4 @xl:grid-cols-2">
        {comparisons.map(({ title, figures, percent, note }) => (
          <li key={title}>
            <p className="text-[15px]">{keepWords(title)}</p>
            {percent !== null && (
              <span aria-hidden="true" className="my-1.5 block h-2 rounded-full bg-kram-track">
                <span
                  className="block h-full rounded-full bg-kram-fill"
                  style={{
                    width: `${Math.min(percent, 100)}%`,
                    minWidth: percent > 0 ? 4 : undefined,
                  }}
                />
              </span>
            )}
            <p className="text-[15px] font-semibold">{keepWords(figures)}</p>
            {note && <p className="text-sm text-kram-soft">{keepWords(note)}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
