import { z } from 'zod';
import { roleSchema } from './common';

export const authStartResponseSchema = z.object({
  authUrl: z.url(),
  state: z.string().min(1),
});

export const authExchangeRequestSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});

export const authUserSchema = z.object({
  authorized: z.boolean(),
  email: z.string().optional(),
  role: roleSchema.optional(),
  tambon: z.string().optional(),
  unitCode: z.string().optional(),
  unitNames: z.array(z.string()).optional(),
  error: z.string().optional(),
});

export const authMeResponseSchema = authUserSchema;

export const authLogoutResponseSchema = z.object({
  ok: z.literal(true),
});

export type AuthStartResponse = z.infer<typeof authStartResponseSchema>;
export type AuthExchangeRequest = z.infer<typeof authExchangeRequestSchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
export type AuthMeResponse = z.infer<typeof authMeResponseSchema>;
export type AuthLogoutResponse = z.infer<typeof authLogoutResponseSchema>;
