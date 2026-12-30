import { and, asc, desc, eq, ilike, inArray, or, type SQL, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type { z } from 'zod';
import type * as schema from '@/db/schema';
import {
  diagrams,
  examTimetableEntries,
  featuredListings,
  mediaAssets,
  pyqPapers,
  pyqSolvedItems,
  questions,
  revisionBlocks,
  subjectOfferings,
  subjects,
  unitWeightages,
} from '@/db/schema';
import { recordAuditLog } from '@/lib/audit';
import { CACHE_KEYS, type CacheClient, invalidateCacheKeys } from '@/lib/cache';
import { BadRequestError, ConflictError, NotFoundError } from '@/lib/errors';
import type { Revalidator } from '@/lib/revalidate';
import type {
  adminSubjectsQuerySchema,
  createDiagramBodySchema,
  createPyqPaperBodySchema,
  createPyqSolvedItemBodySchema,
  createQuestionBodySchema,
  createSubjectBodySchema,
  createTimetableBodySchema,
  listingSlotSchema,
  publishStatusSchema,
  replaceListingSlotBodySchema,
  replaceOfferingsBodySchema,
  replaceRevisionBlocksBodySchema,
  replaceUnitsBodySchema,
  timetableQuerySchema,
  updateDiagramBodySchema,
  updatePyqPaperBodySchema,
  updatePyqSolvedItemBodySchema,
  updateQuestionBodySchema,
  updateSubjectBodySchema,
  updateTimetableBodySchema,
} from './admin-content.schema';

export interface AdminMutationContext {
  actorId: string;
  ipAddress: string | null;
}

export interface AdminContentServiceDeps {
  orm: PostgresJsDatabase<typeof schema>;
  redis: CacheClient;
  revalidator: Revalidator;
}

type PublishStatus = z.infer<typeof publishStatusSchema>;
type ListingSlot = z.infer<typeof listingSlotSchema>;

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const rec = err as { code?: unknown; cause?: { code?: unknown } };
  return rec.code === '23505' || rec.cause?.code === '23505';
}

function escapeLike(input: string): string {
  return input.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function buildDefaultUnits(subjectId: string) {
  return ([1, 2, 3, 4, 5] as const).map((unitNumber) => ({
    subjectId,
    unitNumber,
    title: `Unit ${unitNumber}`,
    marksAsked: 0,
    weightPercent: 20,
    repeatPercent: 0,
    estStudyMinutes: 45,
    mstTag:
      unitNumber <= 2
        ? ('MST-1' as const)
        : unitNumber <= 4
          ? ('MST-2' as const)
          : ('End-Sem' as const),
    syllabusTopics: [] as string[],
    highRepeatTopics: [] as string[],
  }));
}

export interface AdminContentService {
  listSubjects: (
    query: z.infer<typeof adminSubjectsQuerySchema>,
  ) => Promise<Record<string, unknown>>;
  getSubjectDetail: (slug: string) => Promise<Record<string, unknown>>;
  createSubject: (
    input: z.infer<typeof createSubjectBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  updateSubject: (
    slug: string,
    patch: z.infer<typeof updateSubjectBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  setSubjectStatus: (
    slug: string,
    status: PublishStatus,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  deleteSubject: (slug: string, ctx: AdminMutationContext) => Promise<void>;
  replaceSubjectOfferings: (
    slug: string,
    offerings: z.infer<typeof replaceOfferingsBodySchema>['offerings'],
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  replaceUnitWeightages: (
    slug: string,
    units: z.infer<typeof replaceUnitsBodySchema>['units'],
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  createQuestion: (
    slug: string,
    input: z.infer<typeof createQuestionBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  updateQuestion: (
    slug: string,
    questionId: string,
    patch: z.infer<typeof updateQuestionBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  deleteQuestion: (slug: string, questionId: string, ctx: AdminMutationContext) => Promise<void>;
  createDiagram: (
    slug: string,
    input: z.infer<typeof createDiagramBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  updateDiagram: (
    slug: string,
    diagramId: string,
    patch: z.infer<typeof updateDiagramBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  deleteDiagram: (slug: string, diagramId: string, ctx: AdminMutationContext) => Promise<void>;
  createPyqPaper: (
    slug: string,
    input: z.infer<typeof createPyqPaperBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  updatePyqPaper: (
    slug: string,
    paperId: string,
    patch: z.infer<typeof updatePyqPaperBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  deletePyqPaper: (slug: string, paperId: string, ctx: AdminMutationContext) => Promise<void>;
  createPyqSolvedItem: (
    slug: string,
    paperId: string,
    input: z.infer<typeof createPyqSolvedItemBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  updatePyqSolvedItem: (
    slug: string,
    paperId: string,
    itemId: string,
    patch: z.infer<typeof updatePyqSolvedItemBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  deletePyqSolvedItem: (
    slug: string,
    paperId: string,
    itemId: string,
    ctx: AdminMutationContext,
  ) => Promise<void>;
  replaceRevisionBlocks: (
    slug: string,
    blocks: z.infer<typeof replaceRevisionBlocksBodySchema>['blocks'],
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  listFeaturedListings: () => Promise<Record<string, unknown>>;
  replaceFeaturedListingSlot: (
    slot: ListingSlot,
    items: z.infer<typeof replaceListingSlotBodySchema>['items'],
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  listTimetableEntries: (
    query: z.infer<typeof timetableQuerySchema>,
  ) => Promise<Record<string, unknown>>;
  createTimetableEntry: (
    input: z.infer<typeof createTimetableBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  updateTimetableEntry: (
    id: string,
    patch: z.infer<typeof updateTimetableBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  deleteTimetableEntry: (id: string, ctx: AdminMutationContext) => Promise<void>;
}

export function createAdminContentService(deps: AdminContentServiceDeps): AdminContentService {
  const { orm, redis, revalidator } = deps;

  async function requireSubjectBySlug(slug: string) {
    const [subject] = await orm.select().from(subjects).where(eq(subjects.slug, slug)).limit(1);
    if (!subject) {
      throw new NotFoundError(`Subject '${slug}' not found`);
    }
    return subject;
  }

  function normalizeSessions(raw: string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of raw) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(trimmed);
    }
    return out;
  }

  async function syncSubjectStats(tx: AdminContentServiceDeps['orm'], subjectId: string) {
    const [paperCountRows, activeQuestions] = await Promise.all([
      tx
        .select({ count: sql<number>`count(*)::int` })
        .from(pyqPapers)
        .where(and(eq(pyqPapers.subjectId, subjectId), eq(pyqPapers.status, 'published'))),
      tx
        .select({ askedCount: questions.askedCount, sessions: questions.sessions })
        .from(questions)
        .where(and(eq(questions.subjectId, subjectId), eq(questions.isActive, true))),
    ]);

    const papersChecked = paperCountRows[0]?.count ?? 0;
    const totalQuestions = activeQuestions.length;
    const updatePatch: { papersChecked: number; repeatRatePercent?: number; updatedAt: Date } = {
      papersChecked,
      updatedAt: new Date(),
    };

    if (totalQuestions > 0) {
      const repeatedCount = activeQuestions.filter(
        (q) => q.askedCount >= 2 || q.sessions.length >= 2,
      ).length;
      updatePatch.repeatRatePercent = Math.round((repeatedCount / totalQuestions) * 100);
    }

    await tx.update(subjects).set(updatePatch).where(eq(subjects.id, subjectId));
  }

  async function invalidateSubjectCaches(
    subjectSlug: string,
    branchSlug: string,
    semester: number,
    shouldRevalidate: boolean,
  ) {
    await invalidateCacheKeys(redis, [
      CACHE_KEYS.subjectDetail(subjectSlug),
      CACHE_KEYS.branches,
      CACHE_KEYS.branchDetail(branchSlug),
      CACHE_KEYS.semesterDetail(branchSlug, semester),
      CACHE_KEYS.sitemap,
      CACHE_KEYS.listings,
      CACHE_KEYS.cgpaPresets(branchSlug, semester),
    ]);

    if (shouldRevalidate) {
      await revalidator.revalidate({
        tags: ['catalog', `subject:${subjectSlug}`, `branch:${branchSlug}`, 'listings'],
        paths: [
          `/rgpv/${branchSlug}/sem-${semester}/${subjectSlug}`,
          `/rgpv/${branchSlug}/sem-${semester}`,
          `/rgpv/${branchSlug}`,
          '/rgpv',
          '/panic',
          '/sitemap.xml',
          '/llms.txt',
        ],
      });
    }
  }

  return {
    async listSubjects(query) {
      const conditions: SQL[] = [];
      if (query.branch) {
        conditions.push(eq(subjects.canonicalBranchSlug, query.branch));
      }
      if (query.sem !== undefined) {
        conditions.push(eq(subjects.canonicalSemester, query.sem));
      }
      if (query.status) {
        conditions.push(eq(subjects.status, query.status));
      }
      if (query.q) {
        const pattern = `%${escapeLike(query.q)}%`;
        const searchCond = or(ilike(subjects.code, pattern), ilike(subjects.title, pattern));
        if (searchCond) {
          conditions.push(searchCond);
        }
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const offset = (query.page - 1) * query.limit;

      const [rows, countRows] = await Promise.all([
        orm
          .select()
          .from(subjects)
          .where(whereClause)
          .orderBy(desc(subjects.updatedAt))
          .limit(query.limit)
          .offset(offset),
        orm.select({ count: sql<number>`count(*)::int` }).from(subjects).where(whereClause),
      ]);

      const subjectIds = rows.map((r) => r.id);
      const [qCounts, dCounts, pCounts] =
        subjectIds.length > 0
          ? await Promise.all([
              orm
                .select({
                  subjectId: questions.subjectId,
                  count: sql<number>`count(*)::int`,
                })
                .from(questions)
                .where(inArray(questions.subjectId, subjectIds))
                .groupBy(questions.subjectId),
              orm
                .select({
                  subjectId: diagrams.subjectId,
                  count: sql<number>`count(*)::int`,
                })
                .from(diagrams)
                .where(inArray(diagrams.subjectId, subjectIds))
                .groupBy(diagrams.subjectId),
              orm
                .select({
                  subjectId: pyqPapers.subjectId,
                  count: sql<number>`count(*)::int`,
                })
                .from(pyqPapers)
                .where(inArray(pyqPapers.subjectId, subjectIds))
                .groupBy(pyqPapers.subjectId),
            ])
          : [[], [], []];

      const qMap = new Map(qCounts.map((r) => [r.subjectId, r.count]));
      const dMap = new Map(dCounts.map((r) => [r.subjectId, r.count]));
      const pMap = new Map(pCounts.map((r) => [r.subjectId, r.count]));

      return {
        page: query.page,
        limit: query.limit,
        total: countRows[0]?.count ?? 0,
        items: rows.map((s) => {
          const questionCount = qMap.get(s.id) ?? 0;
          const diagramCount = dMap.get(s.id) ?? 0;
          const pyqCount = pMap.get(s.id) ?? 0;
          return {
            ...s,
            counts: { questionCount, diagramCount, pyqCount },
            seoFlags: {
              missingEntitySummary: s.entitySummary.trim().length === 0,
              missingDiagrams: diagramCount === 0,
              missingPyqs: pyqCount === 0,
            },
          };
        }),
      };
    },

    async getSubjectDetail(slug) {
      const subject = await requireSubjectBySlug(slug);
      const [offerings, units, qs, ds, papers, revisions] = await Promise.all([
        orm
          .select()
          .from(subjectOfferings)
          .where(eq(subjectOfferings.subjectId, subject.id))
          .orderBy(asc(subjectOfferings.branchSlug), asc(subjectOfferings.semester)),
        orm
          .select()
          .from(unitWeightages)
          .where(eq(unitWeightages.subjectId, subject.id))
          .orderBy(asc(unitWeightages.unitNumber)),
        orm
          .select()
          .from(questions)
          .where(eq(questions.subjectId, subject.id))
          .orderBy(asc(questions.unitNumber), asc(questions.sortOrder)),
        orm
          .select()
          .from(diagrams)
          .where(eq(diagrams.subjectId, subject.id))
          .orderBy(asc(diagrams.sortOrder)),
        orm
          .select()
          .from(pyqPapers)
          .where(eq(pyqPapers.subjectId, subject.id))
          .orderBy(desc(pyqPapers.year), desc(pyqPapers.sessionSlug)),
        orm
          .select()
          .from(revisionBlocks)
          .where(eq(revisionBlocks.subjectId, subject.id))
          .orderBy(asc(revisionBlocks.unitNumber), asc(revisionBlocks.sortOrder)),
      ]);

      const paperIds = papers.map((p) => p.id);
      const solvedItems =
        paperIds.length > 0
          ? await orm
              .select()
              .from(pyqSolvedItems)
              .where(inArray(pyqSolvedItems.paperId, paperIds))
              .orderBy(asc(pyqSolvedItems.sortOrder))
          : [];

      return {
        subject,
        offerings,
        unitWeightages: units,
        questions: qs,
        diagrams: ds,
        pyqPapers: papers.map((p) => ({
          ...p,
          solvedItems: solvedItems.filter((item) => item.paperId === p.id),
        })),
        revisionBlocks: revisions,
      };
    },

    async createSubject(input, ctx) {
      let created: typeof subjects.$inferSelect;
      try {
        created = await orm.transaction(async (tx) => {
          const [inserted] = await tx
            .insert(subjects)
            .values({
              slug: input.slug,
              code: input.code,
              title: input.title,
              canonicalBranchSlug: input.canonicalBranchSlug,
              canonicalSemester: input.canonicalSemester,
              groupTag: input.groupTag ?? null,
              isElective: input.isElective ?? false,
              electiveGroup: input.electiveGroup ?? null,
              credits: input.credits ?? 4,
              schemeTheoryMarks: input.schemeTheoryMarks ?? 70,
              schemeMidSemMarks: input.schemeMidSemMarks ?? 20,
              schemeQuizMarks: input.schemeQuizMarks ?? 10,
              papersChecked: input.papersChecked ?? 0,
              repeatRatePercent: input.repeatRatePercent ?? 0,
              entitySummary: input.entitySummary ?? '',
              lastVerifiedAt: input.lastVerifiedAt ? new Date(input.lastVerifiedAt) : null,
              status: 'draft',
            })
            .returning();

          if (!inserted) {
            throw new Error('Failed to create subject');
          }

          await tx.insert(subjectOfferings).values({
            subjectId: inserted.id,
            branchSlug: inserted.canonicalBranchSlug,
            semester: inserted.canonicalSemester,
            isCanonical: true,
          });

          await tx.insert(unitWeightages).values(buildDefaultUnits(inserted.id));

          await recordAuditLog(tx, {
            actorId: ctx.actorId,
            action: 'subject.create',
            entityType: 'subject',
            entityId: inserted.id,
            diffSummary: { slug: inserted.slug, code: inserted.code },
            ipAddress: ctx.ipAddress,
          });

          return inserted;
        });
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new ConflictError(`Subject slug '${input.slug}' already exists`);
        }
        throw err;
      }

      return { subject: created };
    },

    async updateSubject(slug, patch, ctx) {
      const existing = await requireSubjectBySlug(slug);
      const now = new Date();

      const updated = await orm.transaction(async (tx) => {
        const [row] = await tx
          .update(subjects)
          .set({
            ...patch,
            lastVerifiedAt:
              patch.lastVerifiedAt === undefined
                ? existing.lastVerifiedAt
                : patch.lastVerifiedAt
                  ? new Date(patch.lastVerifiedAt)
                  : null,
            updatedAt: now,
          })
          .where(eq(subjects.id, existing.id))
          .returning();

        if (!row) {
          throw new NotFoundError(`Subject '${slug}' not found`);
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'subject.update',
          entityType: 'subject',
          entityId: row.id,
          diffSummary: { slug: row.slug, fields: Object.keys(patch) },
          ipAddress: ctx.ipAddress,
        });

        return row;
      });

      await invalidateSubjectCaches(
        updated.slug,
        updated.canonicalBranchSlug,
        updated.canonicalSemester,
        updated.status === 'published',
      );

      return { subject: updated };
    },

    async setSubjectStatus(slug, status, ctx) {
      const existing = await requireSubjectBySlug(slug);
      const now = new Date();

      const updated = await orm.transaction(async (tx) => {
        const [row] = await tx
          .update(subjects)
          .set({
            status,
            publishedAt:
              status === 'published' ? (existing.publishedAt ?? now) : existing.publishedAt,
            updatedAt: now,
          })
          .where(eq(subjects.id, existing.id))
          .returning();

        if (!row) {
          throw new NotFoundError(`Subject '${slug}' not found`);
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'subject.status',
          entityType: 'subject',
          entityId: row.id,
          diffSummary: { slug: row.slug, from: existing.status, to: status },
          ipAddress: ctx.ipAddress,
        });

        return row;
      });

      await invalidateSubjectCaches(
        updated.slug,
        updated.canonicalBranchSlug,
        updated.canonicalSemester,
        existing.status === 'published' || status === 'published',
      );

      return { subject: updated };
    },

    async deleteSubject(slug, ctx) {
      const existing = await requireSubjectBySlug(slug);

      await orm.transaction(async (tx) => {
        await tx.delete(subjects).where(eq(subjects.id, existing.id));
        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'subject.delete',
          entityType: 'subject',
          entityId: existing.id,
          diffSummary: { slug: existing.slug, code: existing.code },
          ipAddress: ctx.ipAddress,
        });
      });

      await invalidateSubjectCaches(
        existing.slug,
        existing.canonicalBranchSlug,
        existing.canonicalSemester,
        existing.status === 'published',
      );
    },

    async replaceSubjectOfferings(slug, offerings, ctx) {
      const subject = await requireSubjectBySlug(slug);
      const hasCanonical = offerings.some(
        (o) =>
          o.branchSlug === subject.canonicalBranchSlug && o.semester === subject.canonicalSemester,
      );
      if (!hasCanonical) {
        throw new BadRequestError(
          `Offerings must include canonical ${subject.canonicalBranchSlug} sem ${subject.canonicalSemester}`,
        );
      }

      const inserted = await orm.transaction(async (tx) => {
        await tx.delete(subjectOfferings).where(eq(subjectOfferings.subjectId, subject.id));
        const rows = await tx
          .insert(subjectOfferings)
          .values(
            offerings.map((o) => ({
              subjectId: subject.id,
              branchSlug: o.branchSlug,
              semester: o.semester,
              isCanonical:
                o.isCanonical ||
                (o.branchSlug === subject.canonicalBranchSlug &&
                  o.semester === subject.canonicalSemester),
            })),
          )
          .returning();

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'subject.offerings.replace',
          entityType: 'subject',
          entityId: subject.id,
          diffSummary: { count: rows.length },
          ipAddress: ctx.ipAddress,
        });
        return rows;
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );

      return { offerings: inserted };
    },

    async replaceUnitWeightages(slug, units, ctx) {
      const subject = await requireSubjectBySlug(slug);
      const existingUnits = await orm
        .select()
        .from(unitWeightages)
        .where(eq(unitWeightages.subjectId, subject.id));
      const existingByUnit = new Map(existingUnits.map((u) => [u.unitNumber, u]));

      const rows = await orm.transaction(async (tx) => {
        await tx.delete(unitWeightages).where(eq(unitWeightages.subjectId, subject.id));
        const inserted = await tx
          .insert(unitWeightages)
          .values(
            units.map((u) => {
              const prev = existingByUnit.get(u.unitNumber);
              return {
                ...u,
                subjectId: subject.id,
                estStudyMinutes: u.estStudyMinutes ?? prev?.estStudyMinutes ?? 45,
                syllabusTopics: u.syllabusTopics ?? prev?.syllabusTopics ?? [],
                highRepeatTopics: u.highRepeatTopics ?? prev?.highRepeatTopics ?? [],
              };
            }),
          )
          .returning();

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'subject.units.replace',
          entityType: 'subject',
          entityId: subject.id,
          diffSummary: { count: inserted.length },
          ipAddress: ctx.ipAddress,
        });
        return inserted;
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );

      return { unitWeightages: rows };
    },

    async createQuestion(slug, input, ctx) {
      const subject = await requireSubjectBySlug(slug);
      const sessions = normalizeSessions(input.sessions);
      const askedCount = sessions.length > 0 ? sessions.length : input.askedCount;
      const created = await orm.transaction(async (tx) => {
        const [row] = await tx
          .insert(questions)
          .values({
            subjectId: subject.id,
            unitNumber: input.unitNumber,
            marks: input.marks,
            askedCount,
            estMinutes: input.estMinutes,
            sessions,
            questionText: input.questionText,
            answerPoints: input.answerPoints,
            hinglishPoints: input.hinglishPoints,
            examFormulaOrKey: input.examFormulaOrKey ?? null,
            sortOrder: input.sortOrder,
            isActive: input.isActive,
          })
          .returning();

        if (!row) {
          throw new Error('Failed to create question');
        }

        await syncSubjectStats(tx, subject.id);

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'question.create',
          entityType: 'question',
          entityId: row.id,
          diffSummary: { subjectSlug: subject.slug, unitNumber: row.unitNumber },
          ipAddress: ctx.ipAddress,
        });
        return row;
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
      return { question: created };
    },

    async updateQuestion(slug, questionId, patch, ctx) {
      const subject = await requireSubjectBySlug(slug);
      const normalizedPatch = { ...patch };
      if (patch.sessions !== undefined) {
        const sessions = normalizeSessions(patch.sessions);
        normalizedPatch.sessions = sessions;
        if (sessions.length > 0) {
          normalizedPatch.askedCount = sessions.length;
        }
      }
      const updated = await orm.transaction(async (tx) => {
        const [row] = await tx
          .update(questions)
          .set({ ...normalizedPatch, updatedAt: new Date() })
          .where(and(eq(questions.id, questionId), eq(questions.subjectId, subject.id)))
          .returning();

        if (!row) {
          throw new NotFoundError('Question not found');
        }

        await syncSubjectStats(tx, subject.id);

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'question.update',
          entityType: 'question',
          entityId: row.id,
          diffSummary: { subjectSlug: subject.slug, fields: Object.keys(patch) },
          ipAddress: ctx.ipAddress,
        });
        return row;
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
      return { question: updated };
    },

    async deleteQuestion(slug, questionId, ctx) {
      const subject = await requireSubjectBySlug(slug);
      await orm.transaction(async (tx) => {
        const [deleted] = await tx
          .delete(questions)
          .where(and(eq(questions.id, questionId), eq(questions.subjectId, subject.id)))
          .returning({ id: questions.id });

        if (!deleted) {
          throw new NotFoundError('Question not found');
        }

        await syncSubjectStats(tx, subject.id);

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'question.delete',
          entityType: 'question',
          entityId: deleted.id,
          diffSummary: { subjectSlug: subject.slug },
          ipAddress: ctx.ipAddress,
        });
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
    },

    async createDiagram(slug, input, ctx) {
      const subject = await requireSubjectBySlug(slug);

      const created = await orm.transaction(async (tx) => {
        if (input.questionId) {
          const [q] = await tx
            .select({ id: questions.id })
            .from(questions)
            .where(and(eq(questions.id, input.questionId), eq(questions.subjectId, subject.id)))
            .limit(1);
          if (!q) {
            throw new BadRequestError('questionId does not belong to this subject');
          }
        }
        if (input.pyqSolvedItemId) {
          const [item] = await tx
            .select({ id: pyqSolvedItems.id })
            .from(pyqSolvedItems)
            .innerJoin(pyqPapers, eq(pyqSolvedItems.paperId, pyqPapers.id))
            .where(
              and(
                eq(pyqSolvedItems.id, input.pyqSolvedItemId),
                eq(pyqPapers.subjectId, subject.id),
              ),
            )
            .limit(1);
          if (!item) {
            throw new BadRequestError('pyqSolvedItemId does not belong to this subject');
          }
        }

        const [row] = await tx
          .insert(diagrams)
          .values({
            subjectId: subject.id,
            questionId: input.questionId ?? null,
            pyqSolvedItemId: input.pyqSolvedItemId ?? null,
            title: input.title,
            caption: input.caption,
            alt: input.alt,
            storageKey: input.storageKey ?? null,
            publicUrl: input.publicUrl ?? null,
            svgMarkup: input.svgMarkup ?? null,
            renderMode: input.renderMode,
            aspectRatio: input.aspectRatio ?? null,
            sortOrder: input.sortOrder,
          })
          .returning();

        if (!row) {
          throw new Error('Failed to create diagram');
        }

        if (input.storageKey) {
          await tx
            .update(mediaAssets)
            .set({ status: 'attached' })
            .where(eq(mediaAssets.storageKey, input.storageKey));
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'diagram.create',
          entityType: 'diagram',
          entityId: row.id,
          diffSummary: { subjectSlug: subject.slug, title: row.title },
          ipAddress: ctx.ipAddress,
        });
        return row;
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
      return { diagram: created };
    },

    async updateDiagram(slug, diagramId, patch, ctx) {
      const subject = await requireSubjectBySlug(slug);
      const updated = await orm.transaction(async (tx) => {
        const [row] = await tx
          .update(diagrams)
          .set(patch)
          .where(and(eq(diagrams.id, diagramId), eq(diagrams.subjectId, subject.id)))
          .returning();

        if (!row) {
          throw new NotFoundError('Diagram not found');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'diagram.update',
          entityType: 'diagram',
          entityId: row.id,
          diffSummary: { subjectSlug: subject.slug, fields: Object.keys(patch) },
          ipAddress: ctx.ipAddress,
        });
        return row;
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
      return { diagram: updated };
    },

    async deleteDiagram(slug, diagramId, ctx) {
      const subject = await requireSubjectBySlug(slug);
      await orm.transaction(async (tx) => {
        const [deleted] = await tx
          .delete(diagrams)
          .where(and(eq(diagrams.id, diagramId), eq(diagrams.subjectId, subject.id)))
          .returning({ id: diagrams.id });

        if (!deleted) {
          throw new NotFoundError('Diagram not found');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'diagram.delete',
          entityType: 'diagram',
          entityId: deleted.id,
          diffSummary: { subjectSlug: subject.slug },
          ipAddress: ctx.ipAddress,
        });
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
    },

    async createPyqPaper(slug, input, ctx) {
      const subject = await requireSubjectBySlug(slug);
      let created: typeof pyqPapers.$inferSelect;
      try {
        created = await orm.transaction(async (tx) => {
          const [row] = await tx
            .insert(pyqPapers)
            .values({
              subjectId: subject.id,
              sessionSlug: input.sessionSlug,
              sessionLabel: input.sessionLabel,
              year: input.year,
              paperCode: input.paperCode,
              pdfStorageKey: input.pdfStorageKey ?? null,
              pdfPublicUrl: input.pdfPublicUrl ?? null,
              pageImages: input.pageImages,
              status: input.status,
            })
            .returning();

          if (!row) {
            throw new Error('Failed to create PYQ paper');
          }

          await syncSubjectStats(tx, subject.id);

          await recordAuditLog(tx, {
            actorId: ctx.actorId,
            action: 'pyq.create',
            entityType: 'pyq_paper',
            entityId: row.id,
            diffSummary: { subjectSlug: subject.slug, sessionSlug: row.sessionSlug },
            ipAddress: ctx.ipAddress,
          });
          return row;
        });
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new ConflictError(`PYQ session '${input.sessionSlug}' already exists`);
        }
        throw err;
      }

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
      return { paper: created };
    },

    async updatePyqPaper(slug, paperId, patch, ctx) {
      const subject = await requireSubjectBySlug(slug);
      const updated = await orm.transaction(async (tx) => {
        const [row] = await tx
          .update(pyqPapers)
          .set({ ...patch, updatedAt: new Date() })
          .where(and(eq(pyqPapers.id, paperId), eq(pyqPapers.subjectId, subject.id)))
          .returning();

        if (!row) {
          throw new NotFoundError('PYQ paper not found');
        }

        await syncSubjectStats(tx, subject.id);

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'pyq.update',
          entityType: 'pyq_paper',
          entityId: row.id,
          diffSummary: { subjectSlug: subject.slug, fields: Object.keys(patch) },
          ipAddress: ctx.ipAddress,
        });
        return row;
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
      return { paper: updated };
    },

    async deletePyqPaper(slug, paperId, ctx) {
      const subject = await requireSubjectBySlug(slug);
      await orm.transaction(async (tx) => {
        const [deleted] = await tx
          .delete(pyqPapers)
          .where(and(eq(pyqPapers.id, paperId), eq(pyqPapers.subjectId, subject.id)))
          .returning({ id: pyqPapers.id });

        if (!deleted) {
          throw new NotFoundError('PYQ paper not found');
        }

        await syncSubjectStats(tx, subject.id);

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'pyq.delete',
          entityType: 'pyq_paper',
          entityId: deleted.id,
          diffSummary: { subjectSlug: subject.slug },
          ipAddress: ctx.ipAddress,
        });
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
    },

    async createPyqSolvedItem(slug, paperId, input, ctx) {
      const subject = await requireSubjectBySlug(slug);
      const created = await orm.transaction(async (tx) => {
        const [paper] = await tx
          .select({ id: pyqPapers.id })
          .from(pyqPapers)
          .where(and(eq(pyqPapers.id, paperId), eq(pyqPapers.subjectId, subject.id)))
          .limit(1);
        if (!paper) {
          throw new NotFoundError('PYQ paper not found');
        }

        const [row] = await tx
          .insert(pyqSolvedItems)
          .values({
            paperId: paper.id,
            qNo: input.qNo,
            unitNumber: input.unitNumber,
            marks: input.marks,
            questionText: input.questionText,
            solutionSteps: input.solutionSteps,
            examTip: input.examTip ?? null,
            sortOrder: input.sortOrder,
          })
          .returning();

        if (!row) {
          throw new Error('Failed to create PYQ solved item');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'pyq_item.create',
          entityType: 'pyq_solved_item',
          entityId: row.id,
          diffSummary: { subjectSlug: subject.slug, qNo: row.qNo },
          ipAddress: ctx.ipAddress,
        });
        return row;
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
      return { item: created };
    },

    async updatePyqSolvedItem(slug, paperId, itemId, patch, ctx) {
      const subject = await requireSubjectBySlug(slug);
      const updated = await orm.transaction(async (tx) => {
        const [paper] = await tx
          .select({ id: pyqPapers.id })
          .from(pyqPapers)
          .where(and(eq(pyqPapers.id, paperId), eq(pyqPapers.subjectId, subject.id)))
          .limit(1);
        if (!paper) {
          throw new NotFoundError('PYQ paper not found');
        }

        const [row] = await tx
          .update(pyqSolvedItems)
          .set(patch)
          .where(and(eq(pyqSolvedItems.id, itemId), eq(pyqSolvedItems.paperId, paper.id)))
          .returning();

        if (!row) {
          throw new NotFoundError('PYQ solved item not found');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'pyq_item.update',
          entityType: 'pyq_solved_item',
          entityId: row.id,
          diffSummary: { subjectSlug: subject.slug, fields: Object.keys(patch) },
          ipAddress: ctx.ipAddress,
        });
        return row;
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
      return { item: updated };
    },

    async deletePyqSolvedItem(slug, paperId, itemId, ctx) {
      const subject = await requireSubjectBySlug(slug);
      await orm.transaction(async (tx) => {
        const [paper] = await tx
          .select({ id: pyqPapers.id })
          .from(pyqPapers)
          .where(and(eq(pyqPapers.id, paperId), eq(pyqPapers.subjectId, subject.id)))
          .limit(1);
        if (!paper) {
          throw new NotFoundError('PYQ paper not found');
        }

        const [deleted] = await tx
          .delete(pyqSolvedItems)
          .where(and(eq(pyqSolvedItems.id, itemId), eq(pyqSolvedItems.paperId, paper.id)))
          .returning({ id: pyqSolvedItems.id });

        if (!deleted) {
          throw new NotFoundError('PYQ solved item not found');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'pyq_item.delete',
          entityType: 'pyq_solved_item',
          entityId: deleted.id,
          diffSummary: { subjectSlug: subject.slug },
          ipAddress: ctx.ipAddress,
        });
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
    },

    async replaceRevisionBlocks(slug, blocks, ctx) {
      const subject = await requireSubjectBySlug(slug);
      const rows = await orm.transaction(async (tx) => {
        await tx.delete(revisionBlocks).where(eq(revisionBlocks.subjectId, subject.id));
        const inserted =
          blocks.length > 0
            ? await tx
                .insert(revisionBlocks)
                .values(blocks.map((b) => ({ subjectId: subject.id, ...b })))
                .returning()
            : [];

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'subject.revision_blocks.replace',
          entityType: 'subject',
          entityId: subject.id,
          diffSummary: { count: inserted.length },
          ipAddress: ctx.ipAddress,
        });
        return inserted;
      });

      await invalidateSubjectCaches(
        subject.slug,
        subject.canonicalBranchSlug,
        subject.canonicalSemester,
        subject.status === 'published',
      );
      return { revisionBlocks: rows };
    },

    async listFeaturedListings() {
      const rows = await orm
        .select({
          id: featuredListings.id,
          slot: featuredListings.slot,
          subjectId: featuredListings.subjectId,
          customBadge: featuredListings.customBadge,
          sortOrder: featuredListings.sortOrder,
          isActive: featuredListings.isActive,
          subjectSlug: subjects.slug,
          subjectCode: subjects.code,
          subjectTitle: subjects.title,
          subjectStatus: subjects.status,
        })
        .from(featuredListings)
        .innerJoin(subjects, eq(featuredListings.subjectId, subjects.id))
        .orderBy(asc(featuredListings.slot), asc(featuredListings.sortOrder));

      return { items: rows };
    },

    async replaceFeaturedListingSlot(slot, items, ctx) {
      const rows = await orm.transaction(async (tx) => {
        await tx.delete(featuredListings).where(eq(featuredListings.slot, slot));
        const inserted =
          items.length > 0
            ? await tx
                .insert(featuredListings)
                .values(
                  items.map((item) => ({
                    slot,
                    subjectId: item.subjectId,
                    customBadge: item.customBadge ?? null,
                    sortOrder: item.sortOrder,
                    isActive: item.isActive,
                  })),
                )
                .returning()
            : [];

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'listings.replace',
          entityType: 'featured_listing',
          entityId: slot,
          diffSummary: { count: inserted.length },
          ipAddress: ctx.ipAddress,
        });
        return inserted;
      });

      await invalidateCacheKeys(redis, [CACHE_KEYS.listings]);
      await revalidator.revalidate({ tags: ['listings'], paths: ['/'] });

      return { slot, items: rows };
    },

    async listTimetableEntries(query) {
      const conditions: SQL[] = [];
      if (query.branch) {
        conditions.push(eq(examTimetableEntries.branchSlug, query.branch));
      }
      if (query.sem !== undefined) {
        conditions.push(eq(examTimetableEntries.semester, query.sem));
      }
      const rows = await orm
        .select()
        .from(examTimetableEntries)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(asc(examTimetableEntries.examDate));

      return { entries: rows };
    },

    async createTimetableEntry(input, ctx) {
      const created = await orm.transaction(async (tx) => {
        const [row] = await tx
          .insert(examTimetableEntries)
          .values({
            branchSlug: input.branchSlug,
            semester: input.semester,
            subjectId: input.subjectId ?? null,
            subjectCode: input.subjectCode,
            subjectTitle: input.subjectTitle,
            examDate: new Date(input.examDate),
            sessionTime: input.sessionTime,
            examCycle: input.examCycle,
            isActive: input.isActive,
          })
          .returning();

        if (!row) {
          throw new Error('Failed to create timetable entry');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'timetable.create',
          entityType: 'timetable_entry',
          entityId: row.id,
          diffSummary: { branchSlug: row.branchSlug, semester: row.semester },
          ipAddress: ctx.ipAddress,
        });
        return row;
      });

      await invalidateCacheKeys(redis, [
        CACHE_KEYS.timetable(),
        CACHE_KEYS.timetable(created.branchSlug),
        CACHE_KEYS.timetable(created.branchSlug, created.semester),
      ]);
      await revalidator.revalidate({ tags: ['timetable'] });

      return { entry: created };
    },

    async updateTimetableEntry(id, patch, ctx) {
      const updated = await orm.transaction(async (tx) => {
        const [row] = await tx
          .update(examTimetableEntries)
          .set({
            ...patch,
            examDate: patch.examDate ? new Date(patch.examDate) : undefined,
          })
          .where(eq(examTimetableEntries.id, id))
          .returning();

        if (!row) {
          throw new NotFoundError('Timetable entry not found');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'timetable.update',
          entityType: 'timetable_entry',
          entityId: row.id,
          diffSummary: { fields: Object.keys(patch) },
          ipAddress: ctx.ipAddress,
        });
        return row;
      });

      await invalidateCacheKeys(redis, [
        CACHE_KEYS.timetable(),
        CACHE_KEYS.timetable(updated.branchSlug),
        CACHE_KEYS.timetable(updated.branchSlug, updated.semester),
      ]);
      await revalidator.revalidate({ tags: ['timetable'] });

      return { entry: updated };
    },

    async deleteTimetableEntry(id, ctx) {
      const deleted = await orm.transaction(async (tx) => {
        const [row] = await tx
          .delete(examTimetableEntries)
          .where(eq(examTimetableEntries.id, id))
          .returning();

        if (!row) {
          throw new NotFoundError('Timetable entry not found');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'timetable.delete',
          entityType: 'timetable_entry',
          entityId: row.id,
          ipAddress: ctx.ipAddress,
        });
        return row;
      });

      await invalidateCacheKeys(redis, [
        CACHE_KEYS.timetable(),
        CACHE_KEYS.timetable(deleted.branchSlug),
        CACHE_KEYS.timetable(deleted.branchSlug, deleted.semester),
      ]);
      await revalidator.revalidate({ tags: ['timetable'] });
    },
  };
}
