/**
 * Dashboard View Link contract (ADR-0014): which parts of the `/` view live in the page URL.
 *
 * Links that were already shared cannot be corrected, so never rename a parameter or tab value:
 * add new names and keep reading the old ones. Free text must never be added here.
 */
import {
  ELDERLY_DIMENSIONS,
  ELDERLY_LIST_GROUPS,
  MAX_TAMBON_FILTER_COUNT,
  MAX_UNIT_FILTER_COUNT,
  SCREENER_HASH,
  SCREENER_STATES,
  type ScreenerState,
} from '@shared/index';
import { normalizeBudgetYear } from '@/lib/budget-year';
import { getOnlyFilteredUnit } from '@/lib/unit-on-view';

const DASHBOARD_TABS = ['overview', 'ncds', 'carb', 'elderly'] as const;
export type DashboardTab = (typeof DASHBOARD_TABS)[number];

/** Where `/` opens for every reader (ADR-0026). A link leaves it out. */
export const DEFAULT_TAB: DashboardTab = 'overview';

/** Parts of the elderly tab besides ความคืบหน้า, where it opens. */
const ELDERLY_SECTIONS = ['results', 'list'] as const;
export type ElderlySection = (typeof ELDERLY_SECTIONS)[number];

/** The group on the list of people. */
const ELDERLY_GROUP_CHOICES = ['all', ...ELDERLY_LIST_GROUPS] as const;
export type ElderlyGroupChoice = (typeof ELDERLY_GROUP_CHOICES)[number];

/** One row per village or per อสม., with their work sheets, in place of the list of people. */
const ELDERLY_SHEETS = ['villages', 'volunteers'] as const;
export type ElderlySheets = (typeof ELDERLY_SHEETS)[number];

/** Narrow the list of people. Named like the filters of the API. */
export const ELDERLY_TRAITS = ['riskLastYear', 'aged80', 'homebound', 'noLastYear'] as const;
export type ElderlyTrait = (typeof ELDERLY_TRAITS)[number];

const DIMENSION_NUMBERS = ELDERLY_DIMENSIONS.map((_, i) => i + 1);

/** `ตำบล|หมู่ที่`, the form of the API filter. */
const VILLAGE_KEY = /^[^|]+\|[1-9]\d?$/;

/** The view inside the elderly tab. */
export interface ElderlyView {
  /** `null` = ความคืบหน้า. */
  section: ElderlySection | null;
  /** Code of the service unit whose card is open; `null` = the first of the chart. */
  focus: string | null;
  /** `null` = not chosen. */
  group: ElderlyGroupChoice | null;
  /** On the list of people. Each one narrows it further. */
  only: ElderlyTrait[];
  /** At risk in this one of the nine dimensions, from 1. Not for a group without risks. */
  dimension: number | null;
  /** `ตำบล|หมู่ที่`, with one service unit chosen. */
  village: string | null;
  /** The one อสม. whose people are listed, by the opaque token of the API and never by name. */
  screenerHash: string | null;
  /** `null` = the list of people. */
  sheets: ElderlySheets | null;
  /** On the list of อสม.; `null` = all of them. */
  state: ScreenerState | null;
}

export const NO_ELDERLY_VIEW: ElderlyView = {
  section: null,
  focus: null,
  group: null,
  only: [],
  dimension: null,
  village: null,
  screenerHash: null,
  sheets: null,
  state: null,
};

export interface DashboardView extends ElderlyView {
  /** `null` = not chosen, so the default fiscal year on the day of opening applies. */
  year: string | null;
  /** `null` = `DEFAULT_TAB`. */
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
}

export interface DashboardViewResult {
  view: DashboardView;
  /**
   * A `year`, `tambons`, `units`, `focus` or `village` value outside the user's options, or a
   * malformed `screenerHash`, was dropped.
   */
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

function parseVillage(raw: string | null): string | null {
  const key = raw?.trim() ?? '';
  return VILLAGE_KEY.test(key) ? key : null;
}

const getTambon = (village: string) => village.slice(0, village.lastIndexOf('|'));

function isAllowed(value: string, allowed: readonly string[] | null): boolean {
  return allowed === null || allowed.includes(value);
}

/** Reads the well-formed values from a URL, before they are checked against the user's options. */
export function parseDashboardView(params: URLSearchParams): DashboardViewResult {
  const rawYear = params.get('year')?.trim();
  const year = normalizeBudgetYear(rawYear);
  const rawHash = params.get('screenerHash')?.trim();
  const screenerHash = rawHash && SCREENER_HASH.test(rawHash) ? rawHash : null;
  return {
    view: {
      year,
      tab: parseChoice(params.get('tab'), DASHBOARD_TABS),
      tambons: parseList(params, 'tambons'),
      units: parseList(params, 'units'),
      compare: normalizeBudgetYear(params.get('compare')),
      section: parseChoice(params.get('section'), ELDERLY_SECTIONS),
      focus: params.get('focus')?.trim() || null,
      group: parseChoice(params.get('group'), ELDERLY_GROUP_CHOICES),
      only: ELDERLY_TRAITS.filter((trait) => parseList(params, 'only').includes(trait)),
      dimension: DIMENSION_NUMBERS.find((n) => String(n) === params.get('dimension')) ?? null,
      village: parseVillage(params.get('village')),
      screenerHash,
      sheets: parseChoice(params.get('sheets'), ELDERLY_SHEETS),
      state: parseChoice(params.get('state'), SCREENER_STATES),
    },
    hasRejectedFilters:
      (Boolean(rawYear) && year === null) ||
      (params.get('tab') === 'elderly' && Boolean(rawHash) && screenerHash === null),
  };
}

/** Separate from the full check because the user's units are loaded for this year. */
export function resolveLinkedYear(
  view: DashboardView,
  years: readonly string[] | null,
): string | null {
  return view.year && isAllowed(view.year, years) ? view.year : null;
}

/** Nobody in the other groups is at risk in any dimension. */
export const canBeAtRisk = (group: ElderlyGroupChoice | null) =>
  group !== null && group !== 'waiting' && group !== 'normal';

function resolveElderlyView(
  { section, focus, group, only, dimension, village, screenerHash, sheets, state }: ElderlyView,
  units: readonly string[],
  { unitCodes, tambons }: DashboardViewContext,
): ElderlyView {
  const isList = section === 'list';
  const isPeople = isList && sheets === null;
  const hasOneUnit = getOnlyFilteredUnit(units, unitCodes ?? []) !== undefined;
  return {
    section,
    focus: focus !== null && isAllowed(focus, unitCodes) ? focus : null,
    group: isPeople ? group : null,
    only: isPeople ? only : [],
    dimension: isPeople && canBeAtRisk(group) ? dimension : null,
    village:
      isPeople && hasOneUnit && village !== null && isAllowed(getTambon(village), tambons)
        ? village
        : null,
    screenerHash: isPeople ? screenerHash : null,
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
  const tambons = view.tambons
    .filter((name) => isAllowed(name, context.tambons))
    .slice(0, MAX_TAMBON_FILTER_COUNT);
  const units = view.units
    .filter((code) => isAllowed(code, context.unitCodes))
    .slice(0, MAX_UNIT_FILTER_COUNT);
  const openTab = view.tab ?? DEFAULT_TAB;
  const elderly =
    openTab === 'elderly' ? resolveElderlyView(view, units, context) : NO_ELDERLY_VIEW;
  const canCompare =
    view.compare !== null &&
    openTab === 'overview' &&
    view.compare !== (year ?? context.defaultYear) &&
    isAllowed(view.compare, context.compareYears);

  return {
    view: {
      year,
      tab: openTab === DEFAULT_TAB ? null : openTab,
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
      (openTab === 'elderly' &&
        (elderly.focus !== view.focus ||
          (view.village !== null && !isAllowed(getTambon(view.village), context.tambons)))),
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
  if (view.village) params.set('village', view.village);
  if (view.screenerHash) params.set('screenerHash', view.screenerHash);
  if (view.sheets) params.set('sheets', view.sheets);
  if (view.state) params.set('state', view.state);
  return params;
}
