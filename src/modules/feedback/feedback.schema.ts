import { z } from 'zod';

const optionalEmail = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val.toLowerCase() : undefined))
  .pipe(z.email().optional());

export const submitFeedbackBodySchema = z.object({
  category: z.enum(['wrong-answer', 'missing-pyq', 'bug', 'feature']),
  subjectCode: z.string().trim().toUpperCase().max(32).optional(),
  branchSlug: z.string().trim().toLowerCase().max(32).optional(),
  semester: z.coerce.number().int().min(1).max(8).optional(),
  message: z.string().trim().min(10, 'Message must be at least 10 characters').max(2000),
  reporterEmail: optionalEmail,
  pageUrl: z.string().trim().max(500).optional(),
  website: z.string().max(200).optional(),
});

export const submitContactBodySchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().trim().toLowerCase(),
  subject: z.string().trim().min(3).max(160),
  message: z.string().trim().min(10, 'Message must be at least 10 characters').max(3000),
  website: z.string().max(200).optional(),
});

export const feedbackAcceptedResponseSchema = z.object({
  id: z.string(),
  accepted: z.literal(true),
});

export type SubmitFeedbackBody = z.infer<typeof submitFeedbackBodySchema>;
export type SubmitContactBody = z.infer<typeof submitContactBodySchema>;
