/** Share of work done with a "today" tick and, when comparing, last year's result as a circle. */
export function Meter({
  percent,
  todayPercent,
  previousPercent = null,
}: {
  percent: number;
  todayPercent: number | null;
  previousPercent?: number | null;
}) {
  return (
    <span
      aria-hidden="true"
      className="relative block h-2.5 min-w-0 flex-1 rounded-full bg-kram-track"
    >
      {percent > 0 && (
        <span
          className="absolute inset-y-0 left-0 min-w-1 rounded-full bg-kram-fill"
          style={{ width: `${percent}%` }}
        />
      )}
      {todayPercent !== null && (
        <span
          className="absolute -inset-y-[5px] -ml-px w-0.5 rounded-full bg-today"
          style={{ left: `${todayPercent}%` }}
        />
      )}
      {previousPercent !== null && (
        <span
          className="absolute -top-0.5 -ml-[7px] size-3.5 rounded-full border-2 border-kram-ink bg-white"
          style={{ left: `${previousPercent}%` }}
        />
      )}
    </span>
  );
}
