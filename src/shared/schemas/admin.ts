import { z } from 'zod';
import { roleSchema } from './common';

export const adminSubdistrictSchema = z.object({
  code: z.string(),
  nameTh: z.string(),
  nameEn: z.string(),
  postalCode: z.string(),
});

export const adminOverviewResponseSchema = z.object({
  activeUsers: z.number().int().nonnegative(),
  totalUsers: z.number().int().nonnegative(),
  activeUnits: z.number().int().nonnegative(),
  totalUnits: z.number().int().nonnegative(),
  unitsWithHospcode9: z.number().int().nonnegative(),
  mappedVillages: z.number().int().nonnegative(),
  totalVillages: z.number().int().nonnegative(),
  recentAuditCount: z.number().int().nonnegative(),
});

export const adminUserItemSchema = z.object({
  email: z.string(),
  role: roleSchema,
  unitCode: z.string(),
  unitNames: z.array(z.string()),
  tambon: z.string(),
  active: z.boolean(),
  notes: z.string(),
  addedAt: z.string(),
  updatedAt: z.string(),
});

export const adminUsersResponseSchema = z.object({
  users: z.array(adminUserItemSchema),
});

export const adminCreateUserRequestSchema = z.object({
  email: z.string().trim().email('รูปแบบอีเมลไม่ถูกต้อง'),
  role: roleSchema,
  unitCodes: z.array(z.string().trim().min(1)).max(20).optional().default([]),
  notes: z.string().trim().max(300).optional().default(''),
  active: z.boolean().optional().default(true),
});

export const adminUpdateUserRequestSchema = z.object({
  role: roleSchema.optional(),
  unitCodes: z.array(z.string().trim().min(1)).max(20).optional(),
  notes: z.string().trim().max(300).optional(),
  active: z.boolean().optional(),
});

export const adminUnitItemSchema = z.object({
  code: z.string(),
  name: z.string(),
  tambon: z.string(),
  subdistrictCode: z.string(),
  hospcode9: z.string(),
  legacy5digitCode: z.string(),
  serviceType: z.string(),
  notes: z.string(),
  active: z.boolean(),
  villageCount: z.number().int().nonnegative(),
  updatedAt: z.string(),
});

export const adminVillageItemSchema = z.object({
  code: z.string(),
  villageCode8digit: z.string(),
  subdistrictCode: z.string(),
  tambon: z.string(),
  villageNo: z.number().int().min(1).max(99),
  nameTh: z.string(),
  unitCode: z.string(),
  unitName: z.string(),
  hospcode9: z.string(),
  isPrimaryLocation: z.boolean(),
  households: z.number().int().nonnegative(),
  notes: z.string(),
  active: z.boolean(),
  updatedAt: z.string(),
});

export const adminUnitAreaSummarySchema = z.object({
  unitCode: z.string(),
  unitName: z.string(),
  hospcode9: z.string(),
  serviceType: z.string(),
  active: z.boolean(),
  villageCount: z.number().int().nonnegative(),
  tambons: z.array(z.string()),
  villageSummary: z.array(
    z.object({
      tambon: z.string(),
      villageNos: z.array(z.number().int()),
    }),
  ),
});

export const adminAreasResponseSchema = z.object({
  subdistricts: z.array(adminSubdistrictSchema),
  units: z.array(adminUnitItemSchema),
  villages: z.array(adminVillageItemSchema),
  unitSummaries: z.array(adminUnitAreaSummarySchema),
});

export const adminAuditLogItemSchema = z.object({
  id: z.number().int(),
  timestampIct: z.string(),
  email: z.string(),
  scope: z.string(),
  action: z.string(),
  details: z.string(),
  createdAt: z.string(),
});

export const adminAuditLogsResponseSchema = z.object({
  records: z.array(adminAuditLogItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  pages: z.number().int().nonnegative(),
  actions: z.array(z.string()),
  /** `RUN_FETCH` rows that match the filters but were left out because of `hideSync`. */
  hiddenSyncCount: z.number().int().nonnegative(),
});

export type AdminSubdistrict = z.infer<typeof adminSubdistrictSchema>;
export type AdminOverviewResponse = z.infer<typeof adminOverviewResponseSchema>;
export type AdminUserItem = z.infer<typeof adminUserItemSchema>;
export type AdminUsersResponse = z.infer<typeof adminUsersResponseSchema>;
export type AdminCreateUserRequest = z.infer<typeof adminCreateUserRequestSchema>;
export type AdminUpdateUserRequest = z.infer<typeof adminUpdateUserRequestSchema>;
export type AdminUnitItem = z.infer<typeof adminUnitItemSchema>;
export type AdminVillageItem = z.infer<typeof adminVillageItemSchema>;
export type AdminUnitAreaSummary = z.infer<typeof adminUnitAreaSummarySchema>;
export type AdminAreasResponse = z.infer<typeof adminAreasResponseSchema>;
export type AdminAuditLogItem = z.infer<typeof adminAuditLogItemSchema>;
export type AdminAuditLogsResponse = z.infer<typeof adminAuditLogsResponseSchema>;
