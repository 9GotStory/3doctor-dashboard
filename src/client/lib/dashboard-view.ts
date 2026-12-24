/**
 * Dashboard View Link contract (ADR-0014): which parts of the `/` view live in the page URL.
 *
 * Links that were already shared cannot be corrected, so never rename a parameter or tab value:
 * add new names and keep reading the old ones. Free text must never be added here.
 */
import { MAX_TAMBON_FILTER_COUNT, MAX_UNIT_FILTER_COUNT } from '@shared/index';
import { normalizeBudgetYear } from '@/lib/budget-year';

const DASHBOARD_TABS = ['overview', 'ncds', 'carb', 'elderly'] as const;
export type DashboardTab = (typeof DASHBOARD_TABS)[number];

export interface DashboardView {
  /** `null` = not chosen, so the default fiscal year on the day of opening applies. */
  year: string | null;
  /** `null` = the user's default tab. */
  tab: DashboardTab | null;
  tambons: string[];
  units: string[];
  /** `null` = not comparing. */
  compare: string | null;
}

/** What this user may select. A `null` list is not known (yet) and is left for the Worker to judge. */
export interface DashboardViewContext {
  years: readonly string[] | null;
  compareYears: readonly string[] | null;
  defaultYear: string;
  tambons: readonly string[] | null;
  unitCodes: readonly string[] | null;
  defaultTab: DashboardTab;
  canViewOverview: boolean;
}

export interface DashboardViewResult {
  view: DashboardView;
  /** A `year`, `tambons` or `units` value was dropped. Invalid `tab` / `compare` stay silent. */
  hasRejectedFilters: boolean;
}

function parseList(params: URLSearchParams, name: string): string[] {
  const values = params
    .getAll(name)
    .flatMap((raw) => raw.split(','))
    .map((value) => value.trim())
    .filter(Boolean);
  return [...new Set(values)];
}

function parseTab(raw: string | null): DashboardTab | null {
  return DASHBOARD_TABS.find((tab) => tab === raw) ?? null;
}

function isAllowed(value: string, allowed: readonly string[] | null): boolean {
  return allowed === null || allowed.includes(value);
}

/** Reads the well-formed values from a URL, before they are checked against the user's options. */
export function parseDashboardView(params: URLSearchParams): DashboardViewResult {
  const rawYear = params.get('year')?.trim();
  const year = normalizeBudgetYear(rawYear);
  return {
    view: {
      year,
      tab: parseTab(params.get('tab')),
      tambons: parseList(params, 'tambons'),
      units: parseList(params, 'units'),
      compare: normalizeBudgetYear(params.get('compare')),
    },
    hasRejectedFilters: Boolean(rawYear) && year === null,
  };
}

/** Separate from the full check because the user's units are loaded for this year. */
export function resolveLinkedYear(
  view: DashboardView,
  years: readonly string[] | null,
): string | null {
  return view.year && isAllowed(view.year, years) ? view.year : null;
}

/** Removes every value the user cannot select and normalizes defaults to `null`. */
export function resolveDashboardView(
  parsed: DashboardViewResult,
  context: DashboardViewContext,
): DashboardViewResult {
  const { view } = parsed;
  const year = resolveLinkedYear(view, context.years);
  const tab = view.tab === 'overview' && !context.canViewOverview ? null : view.tab;
  const tambons = view.tambons
    .filter((name) => isAllowed(name, context.tambons))
    .slice(0, MAX_TAMBON_FILTER_COUNT);
  const units = view.units
    .filter((code) => isAllowed(code, context.unitCodes))
    .slice(0, MAX_UNIT_FILTER_COUNT);
  const canCompare =
    view.compare !== null &&
    (tab ?? context.defaultTab) === 'overview' &&
    view.compare !== (year ?? context.defaultYear) &&
    isAllowed(view.compare, context.compareYears);

  return {
    view: {
      year,
      tab: tab === context.defaultTab ? null : tab,
      tambons,
      units,
      compare: canCompare ? view.compare : null,
    },
    hasRejectedFilters:
      parsed.hasRejectedFilters ||
      year !== view.year ||
      tambons.length !== view.tambons.length ||
      units.length !== view.units.length,
  };
}

export function serializeDashboardView(view: DashboardView): URLSearchParams {
  const params = new URLSearchParams();
  if (view.year) params.set('year', view.year);
  if (view.tab) params.set('tab', view.tab);
  if (view.tambons.length > 0) params.set('tambons', view.tambons.join(','));
  if (view.units.length > 0) params.set('units', view.units.join(','));
  if (view.compare) params.set('compare', view.compare);
  return params;
}
