import { eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '@/db/schema';
import {
  diagrams,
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
import type { Revalidator } from '@/lib/revalidate';
import type { AdminMutationContext } from '@/modules/admin-content/admin-content.service';
import type { ImportSubjectBody } from './admin-import.schema';

export interface AdminImportServiceDeps {
  orm: PostgresJsDatabase<typeof schema>;
  redis: CacheClient;
  revalidator: Revalidator;
}

export interface ImportSummary {
  offerings: number;
  unitWeightages: number;
  questions: number;
  diagrams: number;
  pyqPapers: number;
  solvedItems: number;
  revisionBlocks: number;
}

export interface AdminImportService {
  importSubject: (
    body: ImportSubjectBody,
    dryRun: boolean,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
}

function computeWarningsAndSummary(body: ImportSubjectBody): {
  summary: ImportSummary;
  warnings: string[];
} {
  const warnings: string[] = [];

  if (!body.subject.entitySummary || body.subject.entitySummary.trim().length === 0) {
    warnings.push('subject.entitySummary is empty (recommended for SEO/GEO summaries).');
  }

  const units = body.unitWeightages ?? [];
  if (units.length > 0) {
    const sum = units.reduce((acc, u) => acc + u.weightPercent, 0);
    if (sum !== 100) {
      warnings.push(`unitWeightages weightPercent sums to ${sum} (expected 100).`);
    }
  }

  let diagramCount = 0;
  const qs = body.questions ?? [];
  for (let i = 0; i < qs.length; i += 1) {
    const q = qs[i];
    if (!q) continue;
    if (q.sessions.length === 0) {
      warnings.push(`questions[${i}] has empty sessions list.`);
    }
    for (let j = 0; j < q.diagrams.length; j += 1) {
      diagramCount += 1;
      const d = q.diagrams[j];
      if (!d) continue;
      if (d.alt.trim().length === 0) {
        warnings.push(`questions[${i}].diagrams[${j}] is missing alt text.`);
      }
      if (d.caption.trim().length === 0) {
        warnings.push(`questions[${i}].diagrams[${j}] is missing caption.`);
      }
    }
  }

  let solvedItemCount = 0;
  const papers = body.pyqPapers ?? [];
  for (let i = 0; i < papers.length; i += 1) {
    const p = papers[i];
    if (!p) continue;
    for (let j = 0; j < p.solvedItems.length; j += 1) {
      solvedItemCount += 1;
      const item = p.solvedItems[j];
      if (!item) continue;
      for (let k = 0; k < item.diagrams.length; k += 1) {
        diagramCount += 1;
        const d = item.diagrams[k];
        if (!d) continue;
        if (d.alt.trim().length === 0) {
          warnings.push(`pyqPapers[${i}].solvedItems[${j}].diagrams[${k}] is missing alt text.`);
        }
        if (d.caption.trim().length === 0) {
          warnings.push(`pyqPapers[${i}].solvedItems[${j}].diagrams[${k}] is missing caption.`);
        }
      }
    }
  }

  const summary: ImportSummary = {
    offerings: body.offerings?.length ?? 0,
    unitWeightages: units.length,
    questions: qs.length,
    diagrams: diagramCount,
    pyqPapers: papers.length,
    solvedItems: solvedItemCount,
    revisionBlocks: body.revisionBlocks?.length ?? 0,
  };

  return { summary, warnings };
}

export function createAdminImportService(deps: AdminImportServiceDeps): AdminImportService {
  const { orm, redis, revalidator } = deps;

  return {
    async importSubject(body, dryRun, ctx) {
      const { summary, warnings } = computeWarningsAndSummary(body);

      if (dryRun) {
        return {
          dryRun: true,
          valid: true,
          subjectSlug: body.subject.slug,
          summary,
          warnings,
        };
      }

      const now = new Date();
      const s = body.subject;

      await orm.transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: subjects.id, publishedAt: subjects.publishedAt })
          .from(subjects)
          .where(eq(subjects.slug, s.slug))
          .limit(1);

        let subjectId: string;
        if (existing) {
          subjectId = existing.id;
          await tx
            .update(subjects)
            .set({
              code: s.code,
              title: s.title,
              canonicalBranchSlug: s.canonicalBranchSlug,
              canonicalSemester: s.canonicalSemester,
              groupTag: s.groupTag ?? null,
              isElective: s.isElective ?? false,
              electiveGroup: s.electiveGroup ?? null,
              credits: s.credits ?? 4,
              schemeTheoryMarks: s.schemeTheoryMarks ?? 70,
              schemeMidSemMarks: s.schemeMidSemMarks ?? 20,
              schemeQuizMarks: s.schemeQuizMarks ?? 10,
              papersChecked: s.papersChecked ?? 0,
              repeatRatePercent: s.repeatRatePercent ?? 0,
              entitySummary: s.entitySummary ?? '',
              status: s.status,
              lastVerifiedAt: s.lastVerifiedAt ? new Date(s.lastVerifiedAt) : null,
              publishedAt:
                s.status === 'published' ? (existing.publishedAt ?? now) : existing.publishedAt,
              updatedAt: now,
            })
            .where(eq(subjects.id, existing.id));
        } else {
          const [inserted] = await tx
            .insert(subjects)
            .values({
              slug: s.slug,
              code: s.code,
              title: s.title,
              canonicalBranchSlug: s.canonicalBranchSlug,
              canonicalSemester: s.canonicalSemester,
              groupTag: s.groupTag ?? null,
              isElective: s.isElective ?? false,
              electiveGroup: s.electiveGroup ?? null,
              credits: s.credits ?? 4,
              schemeTheoryMarks: s.schemeTheoryMarks ?? 70,
              schemeMidSemMarks: s.schemeMidSemMarks ?? 20,
              schemeQuizMarks: s.schemeQuizMarks ?? 10,
              papersChecked: s.papersChecked ?? 0,
              repeatRatePercent: s.repeatRatePercent ?? 0,
              entitySummary: s.entitySummary ?? '',
              status: s.status,
              lastVerifiedAt: s.lastVerifiedAt ? new Date(s.lastVerifiedAt) : null,
              publishedAt: s.status === 'published' ? now : null,
            })
            .returning({ id: subjects.id });
          if (!inserted) {
            throw new Error('Failed to insert imported subject');
          }
          subjectId = inserted.id;
        }

        if (body.mode === 'replace_children') {
          await tx.delete(diagrams).where(eq(diagrams.subjectId, subjectId));
          await tx.delete(questions).where(eq(questions.subjectId, subjectId));
          await tx.delete(pyqPapers).where(eq(pyqPapers.subjectId, subjectId));
          await tx.delete(unitWeightages).where(eq(unitWeightages.subjectId, subjectId));
          await tx.delete(revisionBlocks).where(eq(revisionBlocks.subjectId, subjectId));
          await tx.delete(subjectOfferings).where(eq(subjectOfferings.subjectId, subjectId));
        }

        if (body.offerings && body.offerings.length > 0) {
          await tx
            .insert(subjectOfferings)
            .values(
              body.offerings.map((o) => ({
                subjectId,
                branchSlug: o.branchSlug,
                semester: o.semester,
                isCanonical:
                  o.isCanonical ||
                  (o.branchSlug === s.canonicalBranchSlug && o.semester === s.canonicalSemester),
              })),
            )
            .onConflictDoNothing();
        } else {
          await tx
            .insert(subjectOfferings)
            .values({
              subjectId,
              branchSlug: s.canonicalBranchSlug,
              semester: s.canonicalSemester,
              isCanonical: true,
            })
            .onConflictDoNothing();
        }

        if (body.unitWeightages && body.unitWeightages.length > 0) {
          for (const unit of body.unitWeightages) {
            await tx
              .insert(unitWeightages)
              .values({
                subjectId,
                ...unit,
                estStudyMinutes: unit.estStudyMinutes ?? 45,
                syllabusTopics: unit.syllabusTopics ?? [],
                highRepeatTopics: unit.highRepeatTopics ?? [],
              })
              .onConflictDoUpdate({
                target: [unitWeightages.subjectId, unitWeightages.unitNumber],
                set: {
                  title: unit.title,
                  marksAsked: unit.marksAsked,
                  weightPercent: unit.weightPercent,
                  repeatPercent: unit.repeatPercent,
                  estStudyMinutes: unit.estStudyMinutes ?? 45,
                  mstTag: unit.mstTag,
                  syllabusTopics: unit.syllabusTopics ?? [],
                  highRepeatTopics: unit.highRepeatTopics ?? [],
                },
              });
          }
        }

        if (body.questions && body.questions.length > 0) {
          for (const q of body.questions) {
            const [insertedQ] = await tx
              .insert(questions)
              .values({
                subjectId,
                unitNumber: q.unitNumber,
                marks: q.marks,
                askedCount: q.askedCount,
                estMinutes: q.estMinutes,
                sessions: q.sessions,
                questionText: q.questionText,
                answerPoints: q.answerPoints,
                hinglishPoints: q.hinglishPoints,
                examFormulaOrKey: q.examFormulaOrKey ?? null,
                sortOrder: q.sortOrder,
                isActive: q.isActive,
              })
              .returning({ id: questions.id });

            if (insertedQ && q.diagrams.length > 0) {
              await tx.insert(diagrams).values(
                q.diagrams.map((d) => ({
                  subjectId,
                  questionId: insertedQ.id,
                  title: d.title,
                  caption: d.caption,
                  alt: d.alt,
                  storageKey: d.storageKey ?? null,
                  publicUrl: d.publicUrl ?? null,
                  svgMarkup: d.svgMarkup ?? null,
                  renderMode: d.renderMode,
                  aspectRatio: d.aspectRatio ?? null,
                  sortOrder: d.sortOrder,
                })),
              );
            }
          }
        }

        if (body.pyqPapers && body.pyqPapers.length > 0) {
          for (const p of body.pyqPapers) {
            const [insertedPaper] = await tx
              .insert(pyqPapers)
              .values({
                subjectId,
                sessionSlug: p.sessionSlug,
                sessionLabel: p.sessionLabel,
                year: p.year,
                paperCode: p.paperCode,
                pdfStorageKey: p.pdfStorageKey ?? null,
                pdfPublicUrl: p.pdfPublicUrl ?? null,
                pageImages: p.pageImages,
                status: p.status,
              })
              .onConflictDoUpdate({
                target: [pyqPapers.subjectId, pyqPapers.sessionSlug],
                set: {
                  sessionLabel: p.sessionLabel,
                  year: p.year,
                  paperCode: p.paperCode,
                  pdfStorageKey: p.pdfStorageKey ?? null,
                  pdfPublicUrl: p.pdfPublicUrl ?? null,
                  pageImages: p.pageImages,
                  status: p.status,
                  updatedAt: now,
                },
              })
              .returning({ id: pyqPapers.id });

            if (insertedPaper && p.solvedItems.length > 0) {
              for (const item of p.solvedItems) {
                const [insertedItem] = await tx
                  .insert(pyqSolvedItems)
                  .values({
                    paperId: insertedPaper.id,
                    qNo: item.qNo,
                    unitNumber: item.unitNumber,
                    marks: item.marks,
                    questionText: item.questionText,
                    solutionSteps: item.solutionSteps,
                    examTip: item.examTip ?? null,
                    sortOrder: item.sortOrder,
                  })
                  .returning({ id: pyqSolvedItems.id });

                if (insertedItem && item.diagrams.length > 0) {
                  await tx.insert(diagrams).values(
                    item.diagrams.map((d) => ({
                      subjectId,
                      pyqSolvedItemId: insertedItem.id,
                      title: d.title,
                      caption: d.caption,
                      alt: d.alt,
                      storageKey: d.storageKey ?? null,
                      publicUrl: d.publicUrl ?? null,
                      svgMarkup: d.svgMarkup ?? null,
                      renderMode: d.renderMode,
                      aspectRatio: d.aspectRatio ?? null,
                      sortOrder: d.sortOrder,
                    })),
                  );
                }
              }
            }
          }
        }

        if (body.revisionBlocks && body.revisionBlocks.length > 0) {
          await tx
            .insert(revisionBlocks)
            .values(body.revisionBlocks.map((b) => ({ subjectId, ...b })));
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'import.subject',
          entityType: 'subject',
          entityId: subjectId,
          diffSummary: { slug: s.slug, mode: body.mode, summary },
          ipAddress: ctx.ipAddress,
        });
      });

      await invalidateCacheKeys(redis, [
        CACHE_KEYS.subjectDetail(s.slug),
        CACHE_KEYS.branches,
        CACHE_KEYS.branchDetail(s.canonicalBranchSlug),
        CACHE_KEYS.semesterDetail(s.canonicalBranchSlug, s.canonicalSemester),
        CACHE_KEYS.sitemap,
        CACHE_KEYS.listings,
        CACHE_KEYS.cgpaPresets(s.canonicalBranchSlug, s.canonicalSemester),
      ]);

      if (s.status === 'published') {
        await revalidator.revalidate({
          tags: ['catalog', `subject:${s.slug}`],
          paths: [
            `/rgpv/${s.canonicalBranchSlug}/sem-${s.canonicalSemester}/${s.slug}`,
            '/sitemap.xml',
          ],
        });
      }

      return {
        dryRun: false,
        committed: true,
        subjectSlug: s.slug,
        summary,
        warnings,
      };
    },
  };
}
