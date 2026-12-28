import { z } from 'zod';

export const feedbackCategorySchema = z.enum([
  'wrong-answer',
  'missing-pyq',
  'bug',
  'feature',
  'contact',
]);
export const feedbackStatusSchema = z.enum(['open', 'resolved', 'dismissed']);

export const feedbackIdParamsSchema = z.object({
  id: z.uuid(),
});

export const listAdminFeedbackQuerySchema = z.object({
  status: feedbackStatusSchema.optional(),
  category: feedbackCategorySchema.optional(),
  subjectCode: z.string().trim().toUpperCase().max(32).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const updateAdminFeedbackBodySchema = z.object({
  status: feedbackStatusSchema.optional(),
  adminNote: z.string().trim().max(2000).nullable().optional(),
});

export type ListAdminFeedbackQuery = z.infer<typeof listAdminFeedbackQuerySchema>;
export type UpdateAdminFeedbackBody = z.infer<typeof updateAdminFeedbackBodySchema>;
