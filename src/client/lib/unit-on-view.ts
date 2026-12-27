import type { DashboardUnitOption } from '@/types/api';

/** The filters of the page that narrow the area. An empty list = all. */
export interface AreaFilters {
  tambons: readonly string[];
  units: readonly string[];
}

export interface AreaChoice extends AreaFilters {
  /** Every unit the reader can see; empty while unknown. Never holds the district office. */
  unitOptions: readonly DashboardUnitOption[];
}

export const WHOLE_AREA: AreaChoice = { tambons: [], units: [], unitOptions: [] };

/** The one unit that the filters name without any report: the only one chosen, or the only one there is. */
export function getOnlyFilteredUnit(
  chosen: readonly string[],
  codes: readonly string[],
): string | undefined {
  if (chosen.length > 0) return chosen.length === 1 ? chosen[0] : undefined;
  return new Set(codes).size === 1 ? codes[0] : undefined;
}

/**
 * The code of the one service unit on view, which decides the form of every report tab (ADR-0028):
 * the only unit chosen, the only unit of the reader, or the only one with rows in the chosen
 * tambons. The role of the reader never decides.
 *
 * `withRows` and `listed` come from the report of the tab, without the rows that have no unit. The
 * Worker returns those of the district office among them, so neither is ever the one unit.
 */
export function getUnitOnView(
  { tambons, units, unitOptions }: AreaChoice,
  withRows: readonly string[],
  /** Also the units that the report names without a row. */
  listed: readonly string[] = withRows,
): string | undefined {
  // The report also names units that were deactivated, and all there are while the options are unknown
  const known = [...new Set([...unitOptions.map((unit) => unit.code), ...listed])];
  const only = getOnlyFilteredUnit(units, known);
  // A link can name a unit that is not one, such as the district office
  if (only !== undefined) return known.includes(only) ? only : undefined;
  return tambons.length > 0 && withRows.length === 1 ? withRows[0] : undefined;
}
