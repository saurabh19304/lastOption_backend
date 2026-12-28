import { z } from 'zod';

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must contain lowercase alphanumeric segments');

export const publishStatusSchema = z.enum(['draft', 'published', 'archived']);
export const mstTagSchema = z.enum(['MST-1', 'MST-2', 'End-Sem']);
export const diagramRenderModeSchema = z.enum(['line-art', 'framed-paper', 'themed-svg']);
export const listingSlotSchema = z.enum(['popular_now', 'recently_indexed', 'featured_hub']);

export const slugParamsSchema = z.object({ slug: slugSchema });
export const uuidParamsSchema = z.object({ id: z.uuid() });
export const subjectQuestionParamsSchema = z.object({ slug: slugSchema, questionId: z.uuid() });
export const subjectDiagramParamsSchema = z.object({ slug: slugSchema, diagramId: z.uuid() });
export const subjectPaperParamsSchema = z.object({ slug: slugSchema, paperId: z.uuid() });
export const subjectPaperItemParamsSchema = z.object({
  slug: slugSchema,
  paperId: z.uuid(),
  itemId: z.uuid(),
});
export const listingSlotParamsSchema = z.object({ slot: listingSlotSchema });

export const adminSubjectsQuerySchema = z.object({
  branch: slugSchema.optional(),
  sem: z.coerce.number().int().min(1).max(8).optional(),
  status: publishStatusSchema.optional(),
  q: z.string().trim().min(1).max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const createSubjectBodySchema = z.object({
  slug: slugSchema,
  code: z.string().trim().min(1).max(32),
  title: z.string().trim().min(1).max(160),
  canonicalBranchSlug: slugSchema,
  canonicalSemester: z.coerce.number().int().min(1).max(8),
  groupTag: z.enum(['A', 'B']).nullable().optional(),
  isElective: z.boolean().optional(),
  electiveGroup: z.string().trim().max(80).nullable().optional(),
  credits: z.coerce.number().int().min(0).max(12).optional(),
  schemeTheoryMarks: z.coerce.number().int().min(0).max(200).optional(),
  schemeMidSemMarks: z.coerce.number().int().min(0).max(100).optional(),
  schemeQuizMarks: z.coerce.number().int().min(0).max(100).optional(),
  papersChecked: z.coerce.number().int().min(0).max(100).optional(),
  repeatRatePercent: z.coerce.number().int().min(0).max(100).optional(),
  entitySummary: z.string().trim().max(1000).optional(),
  lastVerifiedAt: z.iso.datetime().nullable().optional(),
});

export const updateSubjectBodySchema = createSubjectBodySchema.partial().omit({ slug: true });

export const setSubjectStatusBodySchema = z.object({
  status: publishStatusSchema,
});

export const replaceOfferingsBodySchema = z.object({
  offerings: z
    .array(
      z.object({
        branchSlug: slugSchema,
        semester: z.coerce.number().int().min(1).max(8),
        isCanonical: z.boolean().default(false),
      }),
    )
    .min(1),
});

export const unitWeightageInputSchema = z.object({
  unitNumber: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().min(1).max(160),
  marksAsked: z.coerce.number().int().min(0).max(200).default(0),
  weightPercent: z.coerce.number().int().min(0).max(100).default(20),
  repeatPercent: z.coerce.number().int().min(0).max(100).default(0),
  // Optional so partial updates (e.g. from older consoles) preserve stored values.
  estStudyMinutes: z.coerce.number().int().min(5).max(600).optional(),
  mstTag: mstTagSchema,
  syllabusTopics: z.array(z.string().trim().min(1).max(200)).optional(),
  highRepeatTopics: z.array(z.string().trim().min(1).max(200)).optional(),
});

export const replaceUnitsBodySchema = z.object({
  units: z.array(unitWeightageInputSchema).min(1).max(5),
});

export const createQuestionBodySchema = z.object({
  unitNumber: z.coerce.number().int().min(1).max(5),
  marks: z.coerce.number().int().min(1).max(100),
  askedCount: z.coerce.number().int().min(1).max(100).default(1),
  estMinutes: z.coerce.number().int().min(1).max(240).default(15),
  sessions: z.array(z.string().trim().min(1).max(40)).default([]),
  questionText: z.string().trim().min(1).max(2000),
  answerPoints: z.array(z.string().trim().min(1).max(2000)).default([]),
  hinglishPoints: z.array(z.string().trim().min(1).max(2000)).default([]),
  examFormulaOrKey: z.string().trim().max(500).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const updateQuestionBodySchema = createQuestionBodySchema.partial();

export const createDiagramBodySchema = z
  .object({
    questionId: z.uuid().nullable().optional(),
    pyqSolvedItemId: z.uuid().nullable().optional(),
    title: z.string().trim().min(1).max(160),
    caption: z.string().trim().min(1).max(400),
    alt: z.string().trim().min(1).max(400),
    storageKey: z.string().trim().max(300).nullable().optional(),
    publicUrl: z.url().nullable().optional(),
    svgMarkup: z.string().max(100_000).nullable().optional(),
    renderMode: diagramRenderModeSchema.default('line-art'),
    aspectRatio: z.string().trim().max(24).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).default(0),
  })
  .refine((data) => Boolean(data.questionId) || Boolean(data.pyqSolvedItemId), {
    message: 'Diagram must attach to either questionId or pyqSolvedItemId',
  });

export const updateDiagramBodySchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  caption: z.string().trim().min(1).max(400).optional(),
  alt: z.string().trim().min(1).max(400).optional(),
  storageKey: z.string().trim().max(300).nullable().optional(),
  publicUrl: z.url().nullable().optional(),
  svgMarkup: z.string().max(100_000).nullable().optional(),
  renderMode: diagramRenderModeSchema.optional(),
  aspectRatio: z.string().trim().max(24).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});

export const pageImageSchema = z.object({
  pageNumber: z.coerce.number().int().min(1).max(50),
  storageKey: z.string().trim().max(300).optional(),
  url: z.url().optional(),
  alt: z.string().trim().min(1).max(400),
  caption: z.string().trim().max(400).optional(),
});

export const createPyqPaperBodySchema = z.object({
  sessionSlug: slugSchema,
  sessionLabel: z.string().trim().min(1).max(60),
  year: z.coerce.number().int().min(2000).max(2100),
  paperCode: z.string().trim().min(1).max(40),
  pdfStorageKey: z.string().trim().max(300).nullable().optional(),
  pdfPublicUrl: z.url().nullable().optional(),
  pageImages: z.array(pageImageSchema).default([]),
  status: publishStatusSchema.default('draft'),
});

export const updatePyqPaperBodySchema = createPyqPaperBodySchema.partial();

export const createPyqSolvedItemBodySchema = z.object({
  qNo: z.string().trim().min(1).max(32),
  unitNumber: z.coerce.number().int().min(1).max(5),
  marks: z.coerce.number().int().min(1).max(100),
  questionText: z.string().trim().min(1).max(2000),
  solutionSteps: z.array(z.string().trim().min(1).max(2000)).default([]),
  examTip: z.string().trim().max(500).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

export const updatePyqSolvedItemBodySchema = createPyqSolvedItemBodySchema.partial();

export const revisionBlockInputSchema = z.object({
  unitNumber: z.coerce.number().int().min(1).max(5),
  heading: z.string().trim().min(1).max(160),
  bullets: z.array(z.string().trim().min(1).max(1000)).default([]),
  formulas: z.array(z.string().trim().min(1).max(500)).default([]),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

export const replaceRevisionBlocksBodySchema = z.object({
  blocks: z.array(revisionBlockInputSchema),
});

export const replaceListingSlotBodySchema = z.object({
  items: z.array(
    z.object({
      subjectId: z.uuid(),
      customBadge: z.string().trim().max(60).nullable().optional(),
      sortOrder: z.coerce.number().int().min(0).default(0),
      isActive: z.boolean().default(true),
    }),
  ),
});

export const timetableQuerySchema = z.object({
  branch: slugSchema.optional(),
  sem: z.coerce.number().int().min(1).max(8).optional(),
});

export const createTimetableBodySchema = z.object({
  branchSlug: slugSchema,
  semester: z.coerce.number().int().min(1).max(8),
  subjectId: z.uuid().nullable().optional(),
  subjectCode: z.string().trim().min(1).max(32),
  subjectTitle: z.string().trim().min(1).max(160),
  examDate: z.iso.datetime(),
  sessionTime: z.string().trim().min(1).max(60),
  examCycle: z.string().trim().min(1).max(40),
  isActive: z.boolean().default(true),
});

export const updateTimetableBodySchema = createTimetableBodySchema.partial();

export const okResponseSchema = z.object({ ok: z.literal(true) });
