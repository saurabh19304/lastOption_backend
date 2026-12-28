import { z } from 'zod';

export const adminRoleSchema = z.enum(['founder', 'editor']);

export const loginBodySchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1).max(200),
});

export const revokeSessionParamsSchema = z.object({
  sessionId: z.uuid(),
});

export const adminUserResponseSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  role: adminRoleSchema,
});

export const sessionItemResponseSchema = z.object({
  id: z.uuid(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  isCurrent: z.boolean(),
});

export const loginResponseSchema = z.object({
  user: adminUserResponseSchema,
});

export const meResponseSchema = z.object({
  user: adminUserResponseSchema,
});

export const sessionsResponseSchema = z.object({
  sessions: z.array(sessionItemResponseSchema),
});

export const okResponseSchema = z.object({
  ok: z.literal(true),
});

export type AdminRole = z.infer<typeof adminRoleSchema>;
export type AdminSessionUser = z.infer<typeof adminUserResponseSchema>;
export type SessionItemResponse = z.infer<typeof sessionItemResponseSchema>;
export type LoginBody = z.infer<typeof loginBodySchema>;
export type RevokeSessionParams = z.infer<typeof revokeSessionParamsSchema>;
