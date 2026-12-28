import { z } from 'zod';

export const cgpaPresetsQuerySchema = z.object({
  branch: z.string().trim().toLowerCase().min(1, 'branch is required').max(80),
  sem: z.coerce.number().int().min(1).max(8),
});

export const timetableQuerySchema = z.object({
  branch: z.string().trim().toLowerCase().min(1).max(80).optional(),
  sem: z.coerce.number().int().min(1).max(8).optional(),
});

export const cgpaPresetsResponseSchema = z.object({
  branch: z.string(),
  semester: z.number(),
  gradingRules: z.object({
    scale: z.number(),
    percentageMultiplier: z.number(),
    distinctionMinCgpa: z.number(),
    firstDivisionMinCgpa: z.number(),
    passMinCgpa: z.number(),
  }),
  totalCredits: z.number(),
  subjects: z.array(
    z.object({
      slug: z.string(),
      code: z.string(),
      title: z.string(),
      credits: z.number(),
      schemeTheoryMarks: z.number(),
      schemeMidSemMarks: z.number(),
      schemeQuizMarks: z.number(),
      isElective: z.boolean(),
    }),
  ),
});

export const timetableResponseSchema = z.object({
  entries: z.array(
    z.object({
      id: z.string(),
      branchSlug: z.string(),
      semester: z.number(),
      subjectCode: z.string(),
      subjectTitle: z.string(),
      examDate: z.string(),
      sessionTime: z.string(),
      examCycle: z.string(),
      subjectSlug: z.string().nullable(),
      canonicalBranchSlug: z.string().nullable(),
      canonicalSemester: z.number().nullable(),
    }),
  ),
});

export type CgpaPresetsResponse = z.infer<typeof cgpaPresetsResponseSchema>;
export type TimetableResponse = z.infer<typeof timetableResponseSchema>;
