/**
 * Dashboard View Link contract (ADR-0014): which parts of the `/` view live in the page URL.
 *
 * Links that were already shared cannot be corrected, so never rename a parameter or tab value:
 * add new names and keep reading the old ones. Free text must never be added here.
 */
import {
  ELDERLY_DIMENSIONS,
  ELDERLY_GROUPS,
  MAX_TAMBON_FILTER_COUNT,
  MAX_UNIT_FILTER_COUNT,
  type ScreenerState,
} from '@shared/index';
import { normalizeBudgetYear } from '@/lib/budget-year';

const DASHBOARD_TABS = ['overview', 'ncds', 'carb', 'elderly'] as const;
export type DashboardTab = (typeof DASHBOARD_TABS)[number];

/** Parts of the elderly tab besides ความคืบหน้า, where it opens. */
const ELDERLY_SECTIONS = ['results', 'list'] as const;
export type ElderlySection = (typeof ELDERLY_SECTIONS)[number];

/** The group on the list of people. `screened` = all three groups with a result, and those without. */
const ELDERLY_LIST_GROUPS = [...ELDERLY_GROUPS, 'screened'] as const;
export type ElderlyListGroup = (typeof ELDERLY_LIST_GROUPS)[number];

/** Work sheets, in place of the list of people. */
const ELDERLY_SHEETS = ['villages', 'volunteers'] as const;
export type ElderlySheets = (typeof ELDERLY_SHEETS)[number];

/** Narrow the waiting list to the people to screen first. Named like the filters of the API. */
const ELDERLY_TRAITS = ['riskLastYear', 'aged80', 'homebound'] as const;
export type ElderlyTrait = (typeof ELDERLY_TRAITS)[number];

const DIMENSION_NUMBERS = ELDERLY_DIMENSIONS.map((_, i) => i + 1);

/** The อสม. on the work sheets, who all have people waiting. */
const SHEET_STATES = ['partWay', 'notStarted'] as const satisfies readonly ScreenerState[];
export type SheetState = (typeof SHEET_STATES)[number];

/** The view inside the elderly tab. */
export interface ElderlyView {
  /** `null` = ความคืบหน้า. */
  section: ElderlySection | null;
  /** Code of the service unit whose card is open; `null` = the first of the chart. */
  focus: string | null;
  /** `null` = not chosen. */
  group: ElderlyListGroup | null;
  /** On the waiting list. Each one narrows it further. */
  only: ElderlyTrait[];
  /** On the list of everyone screened: at risk in this one of the nine dimensions, from 1. */
  dimension: number | null;
  /** `null` = the list of people. */
  sheets: ElderlySheets | null;
  /** On the sheets by volunteer; `null` = every อสม. with people waiting. */
  state: SheetState | null;
}

export const NO_ELDERLY_VIEW: ElderlyView = {
  section: null,
  focus: null,
  group: null,
  only: [],
  dimension: null,
  sheets: null,
  state: null,
};

export interface DashboardView extends ElderlyView {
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
  /** A `year`, `tambons`, `units` or `focus` value was dropped. The other parameters stay silent. */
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

function parseChoice<T extends string>(raw: string | null, choices: readonly T[]): T | null {
  return choices.find((choice) => choice === raw) ?? null;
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
      tab: parseChoice(params.get('tab'), DASHBOARD_TABS),
      tambons: parseList(params, 'tambons'),
      units: parseList(params, 'units'),
      compare: normalizeBudgetYear(params.get('compare')),
      section: parseChoice(params.get('section'), ELDERLY_SECTIONS),
      focus: params.get('focus')?.trim() || null,
      group: parseChoice(params.get('group'), ELDERLY_LIST_GROUPS),
      only: ELDERLY_TRAITS.filter((trait) => parseList(params, 'only').includes(trait)),
      dimension: DIMENSION_NUMBERS.find((n) => String(n) === params.get('dimension')) ?? null,
      sheets: parseChoice(params.get('sheets'), ELDERLY_SHEETS),
      state: parseChoice(params.get('state'), SHEET_STATES),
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

function resolveElderlyView(
  { section, focus, group, only, dimension, sheets, state }: ElderlyView,
  unitCodes: readonly string[] | null,
): ElderlyView {
  const isList = section === 'list';
  const isWaitingList = isList && sheets === null && (group ?? 'waiting') === 'waiting';
  return {
    section,
    focus: focus !== null && isAllowed(focus, unitCodes) ? focus : null,
    group: isList && sheets === null ? group : null,
    only: isWaitingList ? only : [],
    dimension: isList && sheets === null && group === 'screened' ? dimension : null,
    sheets: isList ? sheets : null,
    state: isList && sheets === 'volunteers' ? state : null,
  };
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
  const openTab = tab ?? context.defaultTab;
  const elderly =
    openTab === 'elderly' ? resolveElderlyView(view, context.unitCodes) : NO_ELDERLY_VIEW;
  const canCompare =
    view.compare !== null &&
    openTab === 'overview' &&
    view.compare !== (year ?? context.defaultYear) &&
    isAllowed(view.compare, context.compareYears);

  return {
    view: {
      year,
      tab: tab === context.defaultTab ? null : tab,
      tambons,
      units,
      compare: canCompare ? view.compare : null,
      ...elderly,
    },
    hasRejectedFilters:
      parsed.hasRejectedFilters ||
      year !== view.year ||
      tambons.length !== view.tambons.length ||
      units.length !== view.units.length ||
      (openTab === 'elderly' && elderly.focus !== view.focus),
  };
}

export function serializeDashboardView(view: DashboardView): URLSearchParams {
  const params = new URLSearchParams();
  if (view.year) params.set('year', view.year);
  if (view.tab) params.set('tab', view.tab);
  if (view.tambons.length > 0) params.set('tambons', view.tambons.join(','));
  if (view.units.length > 0) params.set('units', view.units.join(','));
  if (view.compare) params.set('compare', view.compare);
  if (view.section) params.set('section', view.section);
  if (view.focus) params.set('focus', view.focus);
  if (view.group) params.set('group', view.group);
  if (view.only.length > 0) params.set('only', view.only.join(','));
  if (view.dimension) params.set('dimension', String(view.dimension));
  if (view.sheets) params.set('sheets', view.sheets);
  if (view.state) params.set('state', view.state);
  return params;
}
