import { z } from 'zod';
import { slugSchema } from '@/modules/admin-content/admin-content.schema';

export const mediaPurposeSchema = z.enum(['diagram', 'pyq-scan', 'pyq-pdf']);
export const mediaStatusSchema = z.enum(['pending', 'attached', 'orphaned']);

export const mediaAssetIdParamsSchema = z.object({
  assetId: z.uuid(),
});

export const listMediaQuerySchema = z.object({
  status: mediaStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const presignMediaBodySchema = z.object({
  purpose: mediaPurposeSchema,
  mimeType: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(100)
    .refine((mime) => mime !== 'image/svg+xml', {
      message: 'image/svg+xml uploads are forbidden for security reasons',
    }),
  sizeBytes: z.coerce
    .number()
    .int()
    .min(1)
    .max(5 * 1024 * 1024, 'sizeBytes must not exceed 5 MB'),
  subjectSlug: slugSchema.optional(),
});

export const updateMediaStatusBodySchema = z.object({
  status: mediaStatusSchema,
});
