/**
 * Definitions of ADR-0021 that the registry filters, their figures and the page share.
 */

/** House numbers that stand for "not known". Together with a blank one they form no household. */
export const PLACEHOLDER_HOUSE_NUMBERS = ['0', '999'] as const;

/** Oldest birth year (พ.ศ.) that is taken for a real one. */
export const EARLIEST_BIRTH_YEAR = 2400;

/** Ages in full years; `to: null` is an open band. Bands overlap, because each one is a filter. */
export const PERSONAL_AGE_BANDS = {
  '0-14': { from: 0, to: 14 },
  '15-59': { from: 15, to: 59 },
  '60-up': { from: 60, to: null },
  '60-64': { from: 60, to: 64 },
  '65-79': { from: 65, to: 79 },
  '80-up': { from: 80, to: null },
} as const satisfies Record<string, { from: number; to: number | null }>;

export type PersonalAgeBand = keyof typeof PERSONAL_AGE_BANDS;

export const PERSONAL_AGE_BAND_KEYS = Object.keys(PERSONAL_AGE_BANDS) as PersonalAgeBand[];

/** Values of `elderlyGroup` that are more than one group of the source. */
export const HOMEBOUND_OR_BEDRIDDEN_FILTER = 'homebound_or_bedridden' as const;
export const AGED60_WITHOUT_GROUP_FILTER = 'aged60_without_group' as const;

/** What the list of อสม. can be narrowed to. Points to look at; no official standard sets them. */
export const VOLUNTEER_LOADS = {
  people30: { field: 'people', from: 30 },
  households15: { field: 'households', from: 15 },
  dependents1: { field: 'dependents', from: 1 },
  dependents2: { field: 'dependents', from: 2 },
} as const;

export type VolunteerLoad = keyof typeof VOLUNTEER_LOADS;

export const VOLUNTEER_LOAD_KEYS = Object.keys(VOLUNTEER_LOADS) as VolunteerLoad[];

/** First age of each band of อสม. The first one holds everybody younger, the last one is open. */
export const VOLUNTEER_AGE_BANDS = [0, 40, 50, 60, 70] as const;

/** A unit has "hardly any" อสค. member on record when fewer homes than this share have one. */
export const FEW_OSK_HOME_SHARE = 0.05;
