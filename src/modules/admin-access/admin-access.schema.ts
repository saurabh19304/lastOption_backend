import { z } from 'zod';
import { adminPermissionSchema, adminRoleSchema } from '@/modules/auth/auth.schema';

export const accessUserIdParamsSchema = z.object({
  userId: z.uuid(),
});

export const createAccessUserBodySchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().trim().toLowerCase(),
  role: adminRoleSchema,
  permissions: z.array(adminPermissionSchema).default([]),
  password: z.string().min(10).max(200).optional(),
});

export const updateAccessUserBodySchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    email: z.email().trim().toLowerCase().optional(),
    role: adminRoleSchema.optional(),
    permissions: z.array(adminPermissionSchema).optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.email !== undefined ||
      data.role !== undefined ||
      data.permissions !== undefined ||
      data.isActive !== undefined,
    { message: 'Provide at least one field to update' },
  );

export const resetAccessPasswordBodySchema = z
  .object({
    password: z.string().min(10).max(200).optional(),
  })
  .default({});

export type CreateAccessUserBody = z.infer<typeof createAccessUserBodySchema>;
export type UpdateAccessUserBody = z.infer<typeof updateAccessUserBodySchema>;
export type ResetAccessPasswordBody = z.infer<typeof resetAccessPasswordBodySchema>;
