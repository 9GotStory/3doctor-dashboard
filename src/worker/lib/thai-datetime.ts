/** `DD/MM/YYYY_BE HH:mm[:ss]`, the text form that sync writes to `sync_meta.updated_at`. */
const THAI_DATE_TIME = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})(?::(\d{2}))?$/;

const BUDDHIST_ERA_OFFSET = 543;
const ICT_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Reads a stored sync time (Thai text in ICT, or ISO 8601) as epoch ms; `null` when it holds no date. */
export function parseSyncDateTime(value: string): number | null {
  const thai = THAI_DATE_TIME.exec(value.trim());
  const ms = thai
    ? Date.UTC(
        Number(thai[3]) - BUDDHIST_ERA_OFFSET,
        Number(thai[2]) - 1,
        Number(thai[1]),
        Number(thai[4]),
        Number(thai[5]),
        Number(thai[6] ?? 0),
      ) - ICT_OFFSET_MS
    : Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/** Returns the latest of `values` in calendar order, unchanged, or `'-'` when none holds a date. */
export function latestSyncDateTime(values: Iterable<string | null | undefined>): string {
  let latest = '-';
  let latestMs = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    const ms = value ? parseSyncDateTime(value) : null;
    if (value && ms !== null && ms > latestMs) {
      latest = value;
      latestMs = ms;
    }
  }
  return latest;
}

/** The calendar year (พ.ศ.) of a moment in Thailand. */
export function thaiCalendarYear(ms: number): number {
  return new Date(ms + ICT_OFFSET_MS).getUTCFullYear() + BUDDHIST_ERA_OFFSET;
}
