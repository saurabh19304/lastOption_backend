import { z } from 'zod';

const optionalUrlSchema = z
  .union([z.url(), z.literal(''), z.null()])
  .optional()
  .transform((val) => {
    if (!val) return null;
    return val;
  });

export const teamLinksSchema = z
  .object({
    github: optionalUrlSchema,
    linkedin: optionalUrlSchema,
    x: optionalUrlSchema,
    website: optionalUrlSchema,
  })
  .default({ github: null, linkedin: null, x: null, website: null });

export const teamIdParamsSchema = z.object({
  id: z.uuid(),
});

export const createTeamMemberBodySchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase alphanumeric with hyphens'),
  name: z.string().trim().min(1).max(120),
  role: z.string().trim().min(1).max(160),
  craft: z.string().trim().min(1).max(40).default('Builder'),
  ownership: z.string().trim().max(400).default(''),
  bio: z.string().trim().max(600).default(''),
  photoUrl: optionalUrlSchema,
  photoStorageKey: z.string().trim().max(300).nullable().optional(),
  initials: z
    .string()
    .trim()
    .min(1)
    .max(4)
    .transform((v) => v.toUpperCase()),
  tier: z.enum(['core', 'operations']).default('core'),
  links: teamLinksSchema,
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const updateTeamMemberBodySchema = createTeamMemberBodySchema.partial();

export const reorderTeamBodySchema = z.object({
  ids: z.array(z.uuid()).min(1),
});

export type CreateTeamMemberInput = z.infer<typeof createTeamMemberBodySchema>;
export type UpdateTeamMemberInput = z.infer<typeof updateTeamMemberBodySchema>;
