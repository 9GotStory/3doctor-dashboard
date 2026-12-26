import { z } from 'zod';
import { VOLUNTEER_LOAD_KEYS } from '../personal-registry';

/**
 * Figures of the tabs on `/personal` (ADR-0021). No citizen name, address, phone number or national
 * ID; only the schemas of doctors and อสม. have names. "Dependent" means homebound or bedridden
 * (ติดบ้านหรือติดเตียง).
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
  /** Homebound or bedridden and aged 60 and over, the part that is a share of `aged60`. */
  aged60Dependents: count,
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
  /** Households of `people`. One household counts in one unit, village and tambon. */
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
    /** In no household: no usable house number, or no หมู่. */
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

const doctorSchema = z.object({
  name: z.string(),
  people: count,
  /** Service units and villages of these people. */
  units: z.array(z.object(unitFields)),
  villages: count,
});

/** How many volunteers have exactly `count` people or households. */
const distributionSchema = z.array(z.object({ count, volunteers: count }));

/** Names of doctors and อสม. are for district roles only, as all of `/api/personal/*`. */
export const personalDoctorsResponseSchema = z.object({
  ageYear: z.number().int(),
  people: count,
  /** Every combination of the three doctors, with those recorded as `true`. */
  combinations: z.array(
    z.object({ doctor1: z.boolean(), doctor2: z.boolean(), doctor3: z.boolean(), people: count }),
  ),
  units: z.array(
    z.object({
      ...unitFields,
      people: count,
      missingDoctor1: count,
      missingDoctor2: count,
      missingDoctor3: count,
    }),
  ),
  doctor2: z.array(doctorSchema),
  doctor3: z.array(doctorSchema),
  volunteers: z.object({
    total: count,
    people: distributionSchema,
    households: distributionSchema,
    /** `null` without volunteers. */
    medianPeople: z.number().nullable(),
    medianHouseholds: z.number().nullable(),
    /** Volunteers in the list for each value of its `load` filter. */
    withLoad: z.record(z.enum(VOLUNTEER_LOAD_KEYS), count),
    unknownAge: count,
    /** By first age. The first band holds everybody younger than the second. */
    ageBands: z.array(z.object({ from: count, volunteers: count })),
    /** People looked after by volunteers aged 60 and over. */
    peopleOfAged60: count,
    units: z.array(
      z.object({
        ...unitFields,
        volunteers: count,
        /** Volunteers whose age is known: the base of the two below. */
        knownAge: count,
        aged60: count,
        aged70: count,
      }),
    ),
  }),
});

export const personalVolunteersResponseSchema = z.object({
  records: z.array(
    z.object({
      /** Value of the `volunteer` filter that lists their people. */
      key: z.string(),
      name: z.string(),
      tambon: z.string(),
      /** The unit where most of their people belong. */
      unitKey: z.string(),
      unitLabel: z.string(),
      /** Villages of their people, the one with most people first. */
      villages: z.array(z.object({ villageNo: count, villageName: z.string(), people: count })),
      people: count,
      households: count,
      aged60: count,
      dependents: count,
      livingAlone: count,
      age: count.nullable(),
    }),
  ),
  total: count,
  page: z.number().int().positive(),
  pages: count,
});

const recordedSchema = z.object({ recorded: count, base: count });

const completenessFields = {
  unitCode: recordedSchema,
  doctor1: recordedSchema,
  doctor2: recordedSchema,
  doctor3: recordedSchema,
  /** Dependency group, of the people of these ages. */
  group60To64: recordedSchema,
  group65Up: recordedSchema,
  /** Households with an อสค. member, of all households. */
  homesWithOsk: recordedSchema,
  phone: recordedSchema,
  disease: recordedSchema,
};

export const personalCompletenessResponseSchema = z.object({
  ageYear: z.number().int(),
  people: count,
  district: z.object(completenessFields),
  units: z.array(
    z.object({
      ...unitFields,
      people: count,
      fields: z.object(completenessFields),
      aged60: count,
      /** Of those, the homebound and bedridden people. */
      aged60Dependents: count,
    }),
  ),
  cautions: z.object({
    under5: count,
    aged5To9: count,
    aged10To14: count,
    diabetes: count,
    hypertension: count,
    /** Homebound and bedridden people of any age. */
    dependents: count,
    dependentsWithoutDisease: count,
    /** People with anything in the phone field. `fields.phone` counts the usable numbers. */
    phonesOnRecord: count,
    /** National IDs that more than one person carries. */
    repeatedIds: count,
    repeatedIdsInSeveralVillages: count,
    codeDiffersFromVillage: count,
    withoutUnitCode: count,
    /** Of those, the people whose village gives the unit. */
    withoutUnitCodeResolved: count,
  }),
});

/** What a weekly snapshot keeps of a service unit (ADR-0022), by the definitions of ADR-0021. */
export const registrySnapshotCountsSchema = z.object({
  people: count,
  aged60: count,
  aged80: count,
  homebound: count,
  bedridden: count,
  /** Homebound or bedridden people without all three doctors. */
  dependentsWithoutThreeDoctors: count,
  aged60WithoutGroup: count,
  missingDoctor1: count,
  missingDoctor2: count,
  missingDoctor3: count,
  withPhone: count,
  withDisease: count,
  homes: count,
  homesWithOsk: count,
});

export const personalSnapshotsResponseSchema = z.object({
  /** Oldest first. The units of a day add up to the district. */
  snapshots: z.array(
    z.object({
      /** Day of the refresh in Thailand, `YYYY-MM-DD`. */
      date: z.string(),
      units: z.array(z.object({ ...unitFields, ...registrySnapshotCountsSchema.shape })),
    }),
  ),
});

export type RegistrySnapshotCounts = z.infer<typeof registrySnapshotCountsSchema>;
export type PersonalSnapshotsResponse = z.infer<typeof personalSnapshotsResponseSchema>;
export type RegistryGroupCounts = z.infer<typeof registryGroupCountsSchema>;
export type PersonalVulnerableResponse = z.infer<typeof personalVulnerableResponseSchema>;
export type PersonalDoctorsResponse = z.infer<typeof personalDoctorsResponseSchema>;
export type PersonalVolunteersResponse = z.infer<typeof personalVolunteersResponseSchema>;
export type PersonalCompletenessResponse = z.infer<typeof personalCompletenessResponseSchema>;
export type PersonalPopulationResponse = z.infer<typeof personalPopulationResponseSchema>;
