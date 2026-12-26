import { formatCount, formatShare, keepWords } from '@/features/overview/format';

/** Citizens counted against ประชากรในพื้นที่รับผิดชอบ: a base to compare with, never a target. */
export function PopulationMeter({
  counted,
  countedLastYear,
  population,
  year,
  previousYear,
}: {
  counted: number;
  /** `null` = the year before states no number. */
  countedLastYear: number | null;
  /** `null` = unknown, so there is no share. */
  population: number | null;
  /** The name of each year, such as `ปีนี้`. */
  year: string;
  previousYear: string;
}) {
  const describe = (count: number) =>
    `${formatCount(count)} คน${population === null ? '' : ` (${formatShare((count / population) * 100)} ของประชากรในทะเบียน)`}`;
  return (
    <>
      <p className="mt-2 text-[15px]">
        {keepWords(year)} <b className="font-semibold">{keepWords(describe(counted))}</b>
      </p>
      {population !== null && (
        <span aria-hidden="true" className="my-2 block h-3 max-w-xl rounded-full bg-kram-track">
          <span
            className="block h-full rounded-full bg-kram-fill"
            style={{
              width: `${Math.min((counted / population) * 100, 100)}%`,
              minWidth: counted > 0 ? 4 : undefined,
            }}
          />
        </span>
      )}
      {countedLastYear !== null && (
        <p className="text-[15px] text-kram-soft">
          {keepWords(`${previousYear} ${describe(countedLastYear)}`)}
        </p>
      )}
    </>
  );
}
