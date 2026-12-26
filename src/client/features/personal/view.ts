import { PERSONAL_DOCTOR_GAP_FILTERS, type PersonalDoctorGapFilter } from '@shared/index';
import { MEASURE_KEYS, type MeasureKey } from './vulnerable';

/** What the URL of `/personal` holds (ADR-0014). Names and values never change once released. */

const TABS = ['vulnerable', 'population', 'doctors', 'completeness', 'list'] as const;
export type PersonalTab = (typeof TABS)[number];

/** Filters of `GET /api/personal`; a blank value means no filter. */
export interface PersonalUrlFilters {
  page: number;
  hospcode: string;
  tambon: string;
  /** `<tambon>|<หมู่>` */
  village: string;
  status: string;
  ageBand: string;
  elderlyGroup: string;
  oskStatus: string;
  disease: string;
  doctorGap: '' | PersonalDoctorGapFilter;
  /** The four below are `1` or blank. */
  livingAlone: string;
  homeWithoutOsk: string;
  noPhone: string;
  noHospcode: string;
  /** Opaque key of an อสม. */
  volunteer: string;
  detailState: 'all' | 'synced' | 'pending';
  activeState: 'active' | 'inactive' | 'all';
}

/** Search text can hold a name or national ID, so it never comes from or enters the URL. */
export type PersonalFilters = PersonalUrlFilters & { search: string };

export const NO_FILTERS: PersonalUrlFilters = {
  page: 1,
  hospcode: '',
  tambon: '',
  village: '',
  status: '',
  ageBand: '',
  elderlyGroup: '',
  oskStatus: '',
  disease: '',
  doctorGap: '',
  livingAlone: '',
  homeWithoutOsk: '',
  noPhone: '',
  noHospcode: '',
  volunteer: '',
  detailState: 'all',
  activeState: 'active',
};

/** A value of the source, which the filter takes as it is. */
export const OSK_MEMBER = 'เป็นสมาชิก';

const FILTER_NAMES = Object.keys(NO_FILTERS) as (keyof PersonalUrlFilters)[];

export const hasFilters = (filters: PersonalUrlFilters) =>
  FILTER_NAMES.some((name) => name !== 'page' && filters[name] !== NO_FILTERS[name]);

/** How many active filters have their control behind “ตัวกรองเพิ่มเติม”. */
export const countHiddenFilters = (filters: PersonalUrlFilters) =>
  (
    ['disease', 'status', 'detailState', 'activeState', 'homeWithoutOsk', 'volunteer'] as const
  ).filter((name) => filters[name] !== NO_FILTERS[name]).length +
  Number(filters.oskStatus !== '' && filters.oskStatus !== OSK_MEMBER);

/**
 * A value that the API does not know stays, and the API refuses it: dropping it here would show more
 * people than the link was made for.
 */
export function parseFilters(params: URLSearchParams): PersonalUrlFilters {
  const text = (name: keyof PersonalUrlFilters) => params.get(name) ?? '';
  const page = Number.parseInt(text('page'), 10);
  const detailState = text('detailState');
  const activeState = text('activeState');
  return {
    page: page >= 1 ? page : 1,
    hospcode: text('hospcode'),
    tambon: text('tambon'),
    village: text('village'),
    status: text('status'),
    ageBand: text('ageBand'),
    elderlyGroup: text('elderlyGroup'),
    oskStatus: text('oskStatus'),
    disease: text('disease'),
    doctorGap: PERSONAL_DOCTOR_GAP_FILTERS.find((gap) => gap === text('doctorGap')) ?? '',
    livingAlone: text('livingAlone'),
    homeWithoutOsk: text('homeWithoutOsk'),
    noPhone: text('noPhone'),
    noHospcode: text('noHospcode'),
    volunteer: text('volunteer'),
    detailState: detailState === 'synced' || detailState === 'pending' ? detailState : 'all',
    activeState: activeState === 'inactive' || activeState === 'all' ? activeState : 'active',
  };
}

/** Sets filters in the query string of the list tab; a default value leaves it. */
export function setFilters(params: URLSearchParams, change: Partial<PersonalUrlFilters>) {
  setView(params, change, NO_FILTERS);
  params.set('tab', 'list');
}

/** Links from before the tabs had names of their own carry the filters of the list and no `tab`. */
export function parseTab(params: URLSearchParams): PersonalTab {
  // A tab of the past, whose figures now stand on several tabs
  if (params.get('tab') === 'analytics') return 'vulnerable';
  const tab = TABS.find((name) => name === params.get('tab'));
  if (tab) return tab;
  return FILTER_NAMES.some((name) => params.has(name)) ? 'list' : 'vulnerable';
}

/** What the section on where vulnerable groups are shows. */
export interface PlaceView {
  measure: MeasureKey;
  show: 'chart' | 'table';
  /** Units or villages in the chart, units or tambons in the table. */
  by: 'unit' | 'village' | 'tambon';
  /** Key of the unit whose villages show, or blank for all. */
  unit: string;
}

const NO_PLACE: PlaceView = { measure: 'dependents', show: 'chart', by: 'unit', unit: '' };

export function parsePlace(params: URLSearchParams): PlaceView {
  const show = params.get('show') === 'table' ? 'table' : 'chart';
  const other = show === 'table' ? 'tambon' : 'village';
  const by = params.get('by') === other ? other : 'unit';
  return {
    measure: MEASURE_KEYS.find((key) => key === params.get('measure')) ?? NO_PLACE.measure,
    show,
    by,
    unit: by === 'village' ? (params.get('unit') ?? '') : '',
  };
}

/** Leaves out a value that the page takes for granted. */
function setView<T extends object>(params: URLSearchParams, change: Partial<T>, defaults: T) {
  for (const name of Object.keys(defaults) as (keyof T & string)[]) {
    const value = change[name];
    if (value === undefined) continue;
    if (value === defaults[name]) params.delete(name);
    else params.set(name, String(value));
  }
}

export function setPlace(params: URLSearchParams, change: Partial<PlaceView>) {
  setView(params, change, NO_PLACE);
  params.set('tab', 'vulnerable');
}

/** What the section on the load of อสม. shows. */
export interface VolunteerView {
  /** The histograms, or อสม. by name. */
  show: 'chart' | 'list';
  /** Key of the unit of the อสม., or blank for all. Not `unit`, which belongs to กลุ่มเปราะบาง. */
  volunteerUnit: string;
  /** A `VolunteerLoad` or blank. The API refuses another value, as with the filters of people. */
  load: string;
  /** Not `page`, which belongs to the list of people. */
  volunteerPage: number;
}

const NO_VOLUNTEERS: VolunteerView = {
  show: 'chart',
  volunteerUnit: '',
  load: '',
  volunteerPage: 1,
};

export function parseVolunteers(params: URLSearchParams): VolunteerView {
  const page = Number.parseInt(params.get('volunteerPage') ?? '', 10);
  return {
    show: params.get('show') === 'list' ? 'list' : 'chart',
    volunteerUnit: params.get('volunteerUnit') ?? '',
    load: params.get('load') ?? '',
    volunteerPage: page >= 1 ? page : 1,
  };
}

export function setVolunteers(params: URLSearchParams, change: Partial<VolunteerView>) {
  setView(params, change, NO_VOLUNTEERS);
  params.set('tab', 'doctors');
}
