import { z } from 'zod';
import { roleSchema } from './common';

export const HOSPCODE9_REGEX = /^[A-Z0-9]{9}$/;

export const adminSubdistrictSchema = z.object({
  code: z.string(),
  nameTh: z.string(),
  nameEn: z.string(),
  postalCode: z.string(),
});

export const adminUnmappedHospcodeSchema = z.object({
  hospcode: z.string(),
  citizenCount: z.number().int().nonnegative(),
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
  unmappedHospcodes: z.array(adminUnmappedHospcodeSchema),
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

export const adminUnitsResponseSchema = z.object({
  units: z.array(adminUnitItemSchema),
  subdistricts: z.array(adminSubdistrictSchema),
  unmappedHospcodes: z.array(adminUnmappedHospcodeSchema),
});

export const adminCreateUnitRequestSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'กรุณาระบุรหัสหน่วยบริการ')
    .max(20)
    .regex(/^[A-Za-z0-9_-]+$/, 'รหัสหน่วยบริการต้องเป็นตัวอักษรภาษาอังกฤษหรือตัวเลข'),
  name: z.string().trim().min(1, 'กรุณาระบุชื่อหน่วยบริการ').max(200),
  subdistrictCode: z.string().trim().min(1, 'กรุณาเลือกตำบล'),
  hospcode9: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => v === '' || HOSPCODE9_REGEX.test(v), 'รหัส 9 หลักต้องเป็นตัวอักษรพิมพ์ใหญ่หรือตัวเลข 9 หลัก')
    .optional()
    .default(''),
  legacy5digitCode: z.string().trim().max(10).optional().default(''),
  serviceType: z.string().trim().max(100).optional().default(''),
  notes: z.string().trim().max(300).optional().default(''),
  active: z.boolean().optional().default(true),
});

export const adminUpdateUnitRequestSchema = z.object({
  name: z.string().trim().min(1, 'กรุณาระบุชื่อหน่วยบริการ').max(200).optional(),
  subdistrictCode: z.string().trim().min(1, 'กรุณาเลือกตำบล').optional(),
  hospcode9: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => v === '' || HOSPCODE9_REGEX.test(v), 'รหัส 9 หลักต้องเป็นตัวอักษรพิมพ์ใหญ่หรือตัวเลข 9 หลัก')
    .optional(),
  legacy5digitCode: z.string().trim().max(10).optional(),
  serviceType: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(300).optional(),
  active: z.boolean().optional(),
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

export const adminUpdateVillageRequestSchema = z.object({
  unitCode: z.string().trim().max(20).optional(),
  isPrimaryLocation: z.boolean().optional(),
  households: z.number().int().min(0).max(100_000).optional(),
  notes: z.string().trim().max(300).optional(),
  active: z.boolean().optional(),
});

export const adminBulkAssignVillagesRequestSchema = z.object({
  villageCodes: z.array(z.string().trim().min(1)).min(1, 'กรุณาเลือกอย่างน้อย 1 หมู่บ้าน').max(100),
  unitCode: z.string().trim().max(20),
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
export type AdminUnmappedHospcode = z.infer<typeof adminUnmappedHospcodeSchema>;
export type AdminOverviewResponse = z.infer<typeof adminOverviewResponseSchema>;
export type AdminUserItem = z.infer<typeof adminUserItemSchema>;
export type AdminUsersResponse = z.infer<typeof adminUsersResponseSchema>;
export type AdminCreateUserRequest = z.infer<typeof adminCreateUserRequestSchema>;
export type AdminUpdateUserRequest = z.infer<typeof adminUpdateUserRequestSchema>;
export type AdminUnitItem = z.infer<typeof adminUnitItemSchema>;
export type AdminUnitsResponse = z.infer<typeof adminUnitsResponseSchema>;
export type AdminCreateUnitRequest = z.infer<typeof adminCreateUnitRequestSchema>;
export type AdminUpdateUnitRequest = z.infer<typeof adminUpdateUnitRequestSchema>;
export type AdminVillageItem = z.infer<typeof adminVillageItemSchema>;
export type AdminUnitAreaSummary = z.infer<typeof adminUnitAreaSummarySchema>;
export type AdminAreasResponse = z.infer<typeof adminAreasResponseSchema>;
export type AdminUpdateVillageRequest = z.infer<typeof adminUpdateVillageRequestSchema>;
export type AdminBulkAssignVillagesRequest = z.infer<typeof adminBulkAssignVillagesRequestSchema>;
export type AdminAuditLogItem = z.infer<typeof adminAuditLogItemSchema>;
export type AdminAuditLogsResponse = z.infer<typeof adminAuditLogsResponseSchema>;
