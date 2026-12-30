import { z } from 'zod';
import { ADMIN_PERMISSIONS } from './permissions';

export const adminRoleSchema = z.enum(['founder', 'manager', 'developer', 'editor']);
export const adminPermissionSchema = z.enum(ADMIN_PERMISSIONS);

export const loginBodySchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1).max(200),
});

export const revokeSessionParamsSchema = z.object({
  sessionId: z.uuid(),
});

export const updateOwnProfileBodySchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    email: z.email().trim().toLowerCase().optional(),
    currentPassword: z.string().min(1).max(200).optional(),
  })
  .refine((data) => data.name !== undefined || data.email !== undefined, {
    message: 'Provide at least name or email to update',
  });

export const changeOwnPasswordBodySchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10).max(200),
  revokeOtherSessions: z.boolean().optional().default(false),
});

export const adminUserResponseSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  name: z.string(),
  role: adminRoleSchema,
  permissions: z.array(adminPermissionSchema),
  mustChangePassword: z.boolean(),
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
export type UpdateOwnProfileBody = z.infer<typeof updateOwnProfileBodySchema>;
export type ChangeOwnPasswordBody = z.infer<typeof changeOwnPasswordBodySchema>;
