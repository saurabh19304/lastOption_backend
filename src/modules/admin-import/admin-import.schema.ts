import { z } from 'zod';
import {
  createPyqPaperBodySchema,
  createPyqSolvedItemBodySchema,
  createQuestionBodySchema,
  createSubjectBodySchema,
  diagramRenderModeSchema,
  publishStatusSchema,
  revisionBlockInputSchema,
  slugSchema,
  unitWeightageInputSchema,
} from '@/modules/admin-content/admin-content.schema';

export const inlineDiagramSchema = z.object({
  title: z.string().trim().min(1).max(160),
  caption: z.string().trim().max(400).default(''),
  alt: z.string().trim().max(400).default(''),
  storageKey: z.string().trim().max(300).nullable().optional(),
  publicUrl: z.url().nullable().optional(),
  svgMarkup: z.string().max(100_000).nullable().optional(),
  renderMode: diagramRenderModeSchema.default('line-art'),
  aspectRatio: z.string().trim().max(24).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

export const importSubjectQuerySchema = z.object({
  dryRun: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((val) => {
      if (val === false || val === 'false') {
        return false;
      }
      return true;
    }),
});

export const importSubjectBodySchema = z.object({
  mode: z.enum(['upsert', 'replace_children']).default('upsert'),
  subject: createSubjectBodySchema.extend({
    status: publishStatusSchema.default('draft'),
  }),
  offerings: z
    .array(
      z.object({
        branchSlug: slugSchema,
        semester: z.coerce.number().int().min(1).max(8),
        isCanonical: z.boolean().default(false),
      }),
    )
    .optional(),
  unitWeightages: z.array(unitWeightageInputSchema).max(5).optional(),
  questions: z
    .array(
      createQuestionBodySchema.extend({
        diagrams: z.array(inlineDiagramSchema).default([]),
      }),
    )
    .optional(),
  pyqPapers: z
    .array(
      createPyqPaperBodySchema.extend({
        solvedItems: z
          .array(
            createPyqSolvedItemBodySchema.extend({
              diagrams: z.array(inlineDiagramSchema).default([]),
            }),
          )
          .default([]),
      }),
    )
    .optional(),
  revisionBlocks: z.array(revisionBlockInputSchema).optional(),
});

export type ImportSubjectBody = z.infer<typeof importSubjectBodySchema>;
