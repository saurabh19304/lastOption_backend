import { z } from 'zod';

export const auditLogsQuerySchema = z.object({
  action: z.string().trim().min(1).max(80).optional(),
  entityType: z.string().trim().min(1).max(80).optional(),
  actorId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const manualRevalidateBodySchema = z.object({
  tags: z.array(z.string().trim().min(1).max(80)).default([]),
  paths: z.array(z.string().trim().min(1).max(200)).default([]),
  clearCatalogCache: z.boolean().default(false),
});

export type AuditLogsQuery = z.infer<typeof auditLogsQuerySchema>;
export type ManualRevalidateBody = z.infer<typeof manualRevalidateBodySchema>;
