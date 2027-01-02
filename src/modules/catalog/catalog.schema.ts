import { z } from 'zod';

export const normalizedSlugSchema = z.string().trim().toLowerCase().min(1).max(80);
export const semesterParamSchema = z.coerce.number().int().min(1).max(8);

export const branchParamsSchema = z.object({
  branchSlug: normalizedSlugSchema,
});

export const semesterParamsSchema = z.object({
  branchSlug: normalizedSlugSchema,
  semester: semesterParamSchema,
});

export const subjectParamsSchema = z.object({
  slug: normalizedSlugSchema,
});

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1, 'Search query is required').max(80),
  branch: normalizedSlugSchema.optional(),
  limit: z.coerce.number().int().min(1).max(25).default(10),
});

export const coursesQuerySchema = z.object({
  university: normalizedSlugSchema.optional(),
});

export const branchesQuerySchema = z.object({
  university: normalizedSlugSchema.optional(),
  course: normalizedSlugSchema.optional(),
});

export const universitySummarySchema = z.object({
  slug: z.string(),
  code: z.string(),
  name: z.string(),
  city: z.string().nullable(),
  status: z.enum(['draft', 'published', 'archived']),
  isDefault: z.boolean(),
  sortOrder: z.number(),
  courseCount: z.number(),
  branchCount: z.number(),
  publishedSubjectCount: z.number(),
});

export const courseSummarySchema = z.object({
  slug: z.string(),
  universitySlug: z.string(),
  code: z.string(),
  name: z.string(),
  termType: z.enum(['semester', 'year']),
  totalTerms: z.number(),
  status: z.enum(['draft', 'published', 'archived']),
  isDefault: z.boolean(),
  sortOrder: z.number(),
  branchCount: z.number(),
});

export const branchSummarySchema = z.object({
  slug: z.string(),
  universitySlug: z.string().optional(),
  courseSlug: z.string().optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  code: z.string(),
  name: z.string(),
  sortOrder: z.number(),
  isCanonicalFirstYear: z.boolean(),
  publishedSubjectCount: z.number(),
});

export const subjectListItemSchema = z.object({
  slug: z.string(),
  code: z.string(),
  title: z.string(),
  canonicalBranchSlug: z.string(),
  canonicalSemester: z.number(),
  groupTag: z.enum(['A', 'B']).nullable(),
  isElective: z.boolean(),
  credits: z.number(),
  papersChecked: z.number(),
  repeatRatePercent: z.number(),
  lastVerifiedAt: z.string().nullable(),
});

export const branchDetailResponseSchema = z.object({
  branch: z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    sortOrder: z.number(),
    isCanonicalFirstYear: z.boolean(),
  }),
  semesters: z.array(
    z.object({
      semester: z.number(),
      subjects: z.array(subjectListItemSchema),
    }),
  ),
});

export const semesterDetailResponseSchema = z.object({
  branch: z.object({
    slug: z.string(),
    code: z.string(),
    name: z.string(),
    isCanonicalFirstYear: z.boolean(),
  }),
  semester: z.number(),
  scheme: z.object({
    totalCredits: z.number(),
    subjectCount: z.number(),
  }),
  subjects: z.array(subjectListItemSchema),
});

export const diagramResponseSchema = z.object({
  id: z.string(),
  title: z.string(),
  caption: z.string(),
  alt: z.string(),
  publicUrl: z.string().nullable(),
  svgMarkup: z.string().nullable(),
  renderMode: z.enum(['line-art', 'framed-paper', 'themed-svg']),
  aspectRatio: z.string().nullable(),
  sortOrder: z.number(),
});

export const subjectDetailResponseSchema = z.object({
  subject: z.object({
    id: z.string(),
    slug: z.string(),
    code: z.string(),
    title: z.string(),
    canonicalBranchSlug: z.string(),
    canonicalSemester: z.number(),
    groupTag: z.enum(['A', 'B']).nullable(),
    isElective: z.boolean(),
    electiveGroup: z.string().nullable(),
    credits: z.number(),
    schemeTheoryMarks: z.number(),
    schemeMidSemMarks: z.number(),
    schemeQuizMarks: z.number(),
    papersChecked: z.number(),
    repeatRatePercent: z.number(),
    entitySummary: z.string(),
    lastVerifiedAt: z.string().nullable(),
    publishedAt: z.string().nullable(),
    updatedAt: z.string(),
  }),
  unitWeightages: z.array(
    z.object({
      id: z.string(),
      unitNumber: z.number(),
      title: z.string(),
      marksAsked: z.number(),
      weightPercent: z.number(),
      repeatPercent: z.number(),
      estStudyMinutes: z.number(),
      mstTag: z.enum(['MST-1', 'MST-2', 'End-Sem']),
      syllabusTopics: z.array(z.string()),
      highRepeatTopics: z.array(z.string()),
    }),
  ),
  questions: z.array(
    z.object({
      id: z.string(),
      unitNumber: z.number(),
      marks: z.number(),
      askedCount: z.number(),
      estMinutes: z.number(),
      sessions: z.array(z.string()),
      questionText: z.string(),
      answerPoints: z.array(z.string()),
      hinglishPoints: z.array(z.string()),
      examFormulaOrKey: z.string().nullable(),
      sortOrder: z.number(),
      diagrams: z.array(diagramResponseSchema),
    }),
  ),
  pyqPapers: z.array(
    z.object({
      id: z.string(),
      sessionSlug: z.string(),
      sessionLabel: z.string(),
      year: z.number(),
      paperCode: z.string(),
      pdfPublicUrl: z.string().nullable(),
      pageImages: z.array(
        z.object({
          pageNumber: z.number(),
          url: z.string().optional(),
          alt: z.string(),
          caption: z.string().optional(),
        }),
      ),
      solvedItems: z.array(
        z.object({
          id: z.string(),
          qNo: z.string(),
          unitNumber: z.number(),
          marks: z.number(),
          questionText: z.string(),
          solutionSteps: z.array(z.string()),
          examTip: z.string().nullable(),
          sortOrder: z.number(),
          diagrams: z.array(diagramResponseSchema),
        }),
      ),
    }),
  ),
  revisionBlocks: z.array(
    z.object({
      id: z.string(),
      unitNumber: z.number(),
      heading: z.string(),
      bullets: z.array(z.string()),
      formulas: z.array(z.string()),
      sortOrder: z.number(),
    }),
  ),
  siblingSubjects: z.array(
    z.object({
      slug: z.string(),
      code: z.string(),
      title: z.string(),
      papersChecked: z.number(),
      repeatRatePercent: z.number(),
    }),
  ),
});

export const searchResponseSchema = z.object({
  query: z.string(),
  results: z.array(subjectListItemSchema),
});

export const sitemapManifestResponseSchema = z.object({
  branches: z.array(
    z.object({
      slug: z.string(),
      code: z.string(),
      name: z.string(),
    }),
  ),
  semesters: z.array(
    z.object({
      branchSlug: z.string(),
      semester: z.number(),
    }),
  ),
  subjects: z.array(
    z.object({
      slug: z.string(),
      code: z.string(),
      title: z.string(),
      canonicalBranchSlug: z.string(),
      canonicalSemester: z.number(),
      updatedAt: z.string(),
      lastVerifiedAt: z.string().nullable(),
      hasPyqs: z.boolean(),
      hasNotes: z.boolean(),
    }),
  ),
});

export type UniversitySummary = z.infer<typeof universitySummarySchema>;
export type CourseSummary = z.infer<typeof courseSummarySchema>;
export type BranchSummary = z.infer<typeof branchSummarySchema>;
export type SubjectListItem = z.infer<typeof subjectListItemSchema>;
export type BranchDetailResponse = z.infer<typeof branchDetailResponseSchema>;
export type SemesterDetailResponse = z.infer<typeof semesterDetailResponseSchema>;
export type SubjectDetailResponse = z.infer<typeof subjectDetailResponseSchema>;
export type SearchResponse = z.infer<typeof searchResponseSchema>;
export type SitemapManifestResponse = z.infer<typeof sitemapManifestResponseSchema>;
