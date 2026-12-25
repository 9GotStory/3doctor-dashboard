import { z } from 'zod';

/**
 * Figures of the tabs on `/personal` (ADR-0021). Counts only: no citizen name, address, phone
 * number or national ID. "Dependent" means homebound or bedridden (ติดบ้านหรือติดเตียง).
 */

const count = z.number().int().nonnegative();

/** A service unit, or the last group of people whose unit cannot be resolved. */
const unitFields = {
  /** Value of the `hospcode` filter that lists the people of this unit. */
  key: z.string(),
  label: z.string(),
  isUnassigned: z.boolean().optional(),
};

export const registryGroupCountsSchema = z.object({
  people: count,
  aged60: count,
  aged80: count,
  aged80Alone: count,
  homebound: count,
  bedridden: count,
  oskMembers: count,
  missingDoctor1: count,
  missingDoctor2: count,
  missingDoctor3: count,
  dependentsWithDoctor1: count,
  dependentsWithoutThreeDoctors: count,
  dependentsAlone: count,
  /** Someone else is registered in the same household. */
  dependentsWithOthers: count,
  dependentsWithDisease: count,
  dependentsWithPhone: count,
  dependentsInHomesWithoutOsk: count,
  /** Households. One household counts in one unit, village and tambon. */
  homes: count,
  homesWithOsk: count,
  dependentHomes: count,
  dependentHomesWithoutOsk: count,
  /** Nobody aged 15 to 59 lives there. */
  dependentHomesWithoutAdult: count,
  dependentHomesWithSeveral: count,
});

export const personalVulnerableResponseSchema = z.object({
  ageYear: z.number().int(),
  district: registryGroupCountsSchema,
  units: z.array(z.object({ ...unitFields, ...registryGroupCountsSchema.shape })),
  tambons: z.array(z.object({ ...unitFields, ...registryGroupCountsSchema.shape })),
  villages: z.array(
    z.object({
      tambon: z.string(),
      /** 0 for people without a หมู่. */
      villageNo: count,
      villageName: z.string(),
      /** `key` of the unit that looks after the village, or blank. */
      unitKey: z.string(),
      ...registryGroupCountsSchema.shape,
    }),
  ),
  /** Service units that have hardly any อสค. member on record. */
  unitsWithFewOsk: count,
  /** People aged 60 and over, by who is registered in their household. */
  aged60Living: z.object({
    alone: count,
    onlyAged60: count,
    withOthers: count,
    /** No usable house number. */
    unknown: count,
  }),
  /** Homes of people aged 60 and over with children under 15 and nobody aged 15 to 59. */
  aged60HomesWithChildrenOnly: count,
});

export const personalPopulationResponseSchema = z.object({
  ageYear: z.number().int(),
  people: count,
  unknownAge: count,
  /** Five-year bands by first age. The last one is open. */
  ageBands: z.array(z.object({ from: count, male: count, female: count, unstated: count })),
  units: z.array(
    z.object({
      ...unitFields,
      people: count,
      under15: count,
      aged15To59: count,
      aged60: count,
      unknownAge: count,
    }),
  ),
  /** People aged 60 to 74 by year of age. */
  dependencyByAge: z.array(z.object({ age: count, withGroup: count, withoutGroup: count })),
  dependencyByBand: z.array(
    z.object({ from: count, social: count, homebound: count, bedridden: count, none: count }),
  ),
  under60WithGroup: z.object({ people: count, dependents: count }),
  /** People who are in no household, for the notes. */
  withoutHousehold: z.object({
    blankHouseNumber: count,
    placeholderHouseNumber: count,
    /** A house number without a หมู่. */
    noVillage: count,
  }),
});

export type RegistryGroupCounts = z.infer<typeof registryGroupCountsSchema>;
export type PersonalVulnerableResponse = z.infer<typeof personalVulnerableResponseSchema>;
export type PersonalPopulationResponse = z.infer<typeof personalPopulationResponseSchema>;
