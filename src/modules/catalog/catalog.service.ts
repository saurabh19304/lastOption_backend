import { and, asc, desc, eq, ilike, inArray, or } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '@/db/schema';
import {
  branches,
  courses,
  diagrams,
  pyqPapers,
  pyqSolvedItems,
  questions,
  revisionBlocks,
  subjectOfferings,
  subjects,
  unitWeightages,
  universities,
} from '@/db/schema';
import { CACHE_KEYS, CACHE_TTL_SECONDS, type CacheClient, withCache } from '@/lib/cache';
import { NotFoundError } from '@/lib/errors';
import type {
  BranchDetailResponse,
  BranchSummary,
  CourseSummary,
  SearchResponse,
  SemesterDetailResponse,
  SitemapManifestResponse,
  SubjectDetailResponse,
  SubjectListItem,
  UniversitySummary,
} from './catalog.schema';

export interface CatalogServiceDeps {
  orm: PostgresJsDatabase<typeof schema>;
  redis: CacheClient;
}

export interface CatalogService {
  listUniversities: () => Promise<UniversitySummary[]>;
  listCourses: (universitySlug?: string) => Promise<CourseSummary[]>;
  listBranches: (filters?: {
    universitySlug?: string;
    courseSlug?: string;
  }) => Promise<BranchSummary[]>;
  getBranchDetail: (branchSlug: string) => Promise<BranchDetailResponse>;
  getSemesterDetail: (branchSlug: string, semester: number) => Promise<SemesterDetailResponse>;
  getSubjectBySlug: (slug: string) => Promise<SubjectDetailResponse>;
  searchSubjects: (input: { q: string; branch?: string; limit: number }) => Promise<SearchResponse>;
  getSitemapManifest: () => Promise<SitemapManifestResponse>;
}

function toSubjectListItem(row: {
  slug: string;
  code: string;
  title: string;
  canonicalBranchSlug: string;
  canonicalSemester: number;
  groupTag: 'A' | 'B' | null;
  isElective: boolean;
  credits: number;
  papersChecked: number;
  repeatRatePercent: number;
  lastVerifiedAt: Date | null;
}): SubjectListItem {
  return {
    slug: row.slug,
    code: row.code,
    title: row.title,
    canonicalBranchSlug: row.canonicalBranchSlug,
    canonicalSemester: row.canonicalSemester,
    groupTag: row.groupTag,
    isElective: row.isElective,
    credits: row.credits,
    papersChecked: row.papersChecked,
    repeatRatePercent: row.repeatRatePercent,
    lastVerifiedAt: row.lastVerifiedAt ? row.lastVerifiedAt.toISOString() : null,
  };
}

type UnitWeightageRow = typeof unitWeightages.$inferSelect;
type QuestionWeightRow = Pick<typeof questions.$inferSelect, 'unitNumber' | 'marks' | 'askedCount'>;

function isDefaultUnitWeightageRow(
  u: Pick<UnitWeightageRow, 'marksAsked' | 'weightPercent' | 'repeatPercent'>,
): boolean {
  return u.marksAsked === 0 && u.weightPercent === 20 && u.repeatPercent === 0;
}

/**
 * When a subject's unit weightages are still untouched defaults, derive them
 * from active questions so new subjects show real weightage automatically.
 * Manual admin-edited weightages are left unchanged.
 */
export function deriveUnitWeightagesFromQuestions(
  unitRows: UnitWeightageRow[],
  questionRows: QuestionWeightRow[],
): UnitWeightageRow[] {
  if (unitRows.length === 0) return unitRows;
  if (!unitRows.every(isDefaultUnitWeightageRow)) return unitRows;

  const byUnit = new Map<number, QuestionWeightRow[]>();
  for (const q of questionRows) {
    const list = byUnit.get(q.unitNumber) ?? [];
    list.push(q);
    byUnit.set(q.unitNumber, list);
  }

  const totals = unitRows.map((u) => {
    const qs = byUnit.get(u.unitNumber) ?? [];
    const marksAsked = qs.reduce((sum, q) => sum + q.marks, 0);
    const repeatedMarks = qs.reduce((sum, q) => sum + (q.askedCount >= 2 ? q.marks : 0), 0);
    return { unitNumber: u.unitNumber, marksAsked, repeatedMarks };
  });

  const totalMarks = totals.reduce((sum, t) => sum + t.marksAsked, 0);

  const weightByUnit = new Map<number, number>();
  if (totalMarks <= 0) {
    for (const t of totals) weightByUnit.set(t.unitNumber, 0);
  } else {
    const raw = totals.map((t) => {
      const exact = (t.marksAsked / totalMarks) * 100;
      const floor = Math.floor(exact);
      return { unitNumber: t.unitNumber, floor, frac: exact - floor };
    });
    let remaining = 100 - raw.reduce((sum, r) => sum + r.floor, 0);
    const ordered = [...raw].sort((a, b) => b.frac - a.frac || a.unitNumber - b.unitNumber);
    const assigned = new Map<number, number>(raw.map((r) => [r.unitNumber, r.floor]));
    for (const r of ordered) {
      if (remaining <= 0) break;
      assigned.set(r.unitNumber, (assigned.get(r.unitNumber) ?? 0) + 1);
      remaining -= 1;
    }
    for (const [unitNumber, value] of assigned) weightByUnit.set(unitNumber, value);
  }

  return unitRows.map((u) => {
    const t = totals.find((x) => x.unitNumber === u.unitNumber);
    const marksAsked = t?.marksAsked ?? 0;
    const repeatedMarks = t?.repeatedMarks ?? 0;
    const repeatPercent = marksAsked > 0 ? Math.round((repeatedMarks / marksAsked) * 100) : 0;
    return {
      ...u,
      marksAsked,
      weightPercent: weightByUnit.get(u.unitNumber) ?? 0,
      repeatPercent,
    };
  });
}

function escapeLike(input: string): string {
  return input.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

export function createCatalogService(deps: CatalogServiceDeps): CatalogService {
  const { orm, redis } = deps;

  return {
    async listUniversities() {
      return withCache(redis, CACHE_KEYS.universities, CACHE_TTL_SECONDS.universities, async () => {
        const [allUniversities, allCourses, allBranches, publishedSubjects] = await Promise.all([
          orm
            .select()
            .from(universities)
            .where(or(eq(universities.status, 'published'), eq(universities.status, 'draft')))
            .orderBy(asc(universities.sortOrder), asc(universities.name)),
          orm
            .select({
              slug: courses.slug,
              universitySlug: courses.universitySlug,
              status: courses.status,
            })
            .from(courses),
          orm
            .select({
              slug: branches.slug,
              universitySlug: branches.universitySlug,
              status: branches.status,
            })
            .from(branches),
          orm
            .select({
              id: subjects.id,
              branchSlug: subjects.canonicalBranchSlug,
            })
            .from(subjects)
            .where(eq(subjects.status, 'published')),
        ]);

        const branchToUni = new Map(allBranches.map((b) => [b.slug, b.universitySlug]));
        const courseCounts = new Map<string, number>();
        for (const c of allCourses) {
          if (c.status === 'archived') continue;
          courseCounts.set(c.universitySlug, (courseCounts.get(c.universitySlug) ?? 0) + 1);
        }
        const branchCounts = new Map<string, number>();
        for (const b of allBranches) {
          if (b.status === 'archived') continue;
          branchCounts.set(b.universitySlug, (branchCounts.get(b.universitySlug) ?? 0) + 1);
        }
        const subjectCounts = new Map<string, number>();
        for (const s of publishedSubjects) {
          const uni = branchToUni.get(s.branchSlug);
          if (uni) {
            subjectCounts.set(uni, (subjectCounts.get(uni) ?? 0) + 1);
          }
        }

        return allUniversities.map((u) => ({
          slug: u.slug,
          code: u.code,
          name: u.name,
          city: u.city,
          status: u.status,
          isDefault: u.isDefault,
          sortOrder: u.sortOrder,
          courseCount: courseCounts.get(u.slug) ?? 0,
          branchCount: branchCounts.get(u.slug) ?? 0,
          publishedSubjectCount: subjectCounts.get(u.slug) ?? 0,
        }));
      });
    },

    async listCourses(universitySlug) {
      const normalized = universitySlug?.trim().toLowerCase();
      return withCache(redis, CACHE_KEYS.courses(normalized), CACHE_TTL_SECONDS.courses, async () => {
        const whereClause = normalized
          ? and(eq(courses.universitySlug, normalized), or(eq(courses.status, 'published'), eq(courses.status, 'draft')))
          : or(eq(courses.status, 'published'), eq(courses.status, 'draft'));

        const [rows, allBranches] = await Promise.all([
          orm
            .select()
            .from(courses)
            .where(whereClause)
            .orderBy(asc(courses.sortOrder), asc(courses.name)),
          orm
            .select({ courseSlug: branches.courseSlug, status: branches.status })
            .from(branches),
        ]);

        const counts = new Map<string, number>();
        for (const b of allBranches) {
          if (b.status === 'archived') continue;
          counts.set(b.courseSlug, (counts.get(b.courseSlug) ?? 0) + 1);
        }

        return rows.map((c) => ({
          slug: c.slug,
          universitySlug: c.universitySlug,
          code: c.code,
          name: c.name,
          termType: c.termType,
          totalTerms: c.totalTerms,
          status: c.status,
          isDefault: c.isDefault,
          sortOrder: c.sortOrder,
          branchCount: counts.get(c.slug) ?? 0,
        }));
      });
    },

    async listBranches(filters) {
      const list = await withCache(redis, CACHE_KEYS.branches, CACHE_TTL_SECONDS.branches, async () => {
        const allBranches = await orm.select().from(branches).orderBy(asc(branches.sortOrder));
        const offeringRows = await orm
          .select({
            branchSlug: subjectOfferings.branchSlug,
            subjectId: subjectOfferings.subjectId,
          })
          .from(subjectOfferings)
          .innerJoin(subjects, eq(subjectOfferings.subjectId, subjects.id))
          .where(eq(subjects.status, 'published'));

        const canonicalRows = await orm
          .select({
            branchSlug: subjects.canonicalBranchSlug,
            subjectId: subjects.id,
          })
          .from(subjects)
          .where(eq(subjects.status, 'published'));

        const countsByBranch = new Map<string, Set<string>>();
        for (const row of [...offeringRows, ...canonicalRows]) {
          let set = countsByBranch.get(row.branchSlug);
          if (!set) {
            set = new Set<string>();
            countsByBranch.set(row.branchSlug, set);
          }
          set.add(row.subjectId);
        }

        return allBranches.map((branch) => ({
          slug: branch.slug,
          universitySlug: branch.universitySlug,
          courseSlug: branch.courseSlug,
          status: branch.status,
          code: branch.code,
          name: branch.name,
          sortOrder: branch.sortOrder,
          isCanonicalFirstYear: branch.isCanonicalFirstYear,
          publishedSubjectCount: countsByBranch.get(branch.slug)?.size ?? 0,
        }));
      });

      const uni = filters?.universitySlug?.trim().toLowerCase();
      const course = filters?.courseSlug?.trim().toLowerCase();
      return list.filter((b) => {
        if (b.status === 'archived') return false;
        if (uni && b.universitySlug !== uni) return false;
        if (course && b.courseSlug !== course) return false;
        return true;
      });
    },

    async getBranchDetail(branchSlug) {
      const normalized = branchSlug.trim().toLowerCase();
      return withCache(
        redis,
        CACHE_KEYS.branchDetail(normalized),
        CACHE_TTL_SECONDS.branchDetail,
        async () => {
          const [branch] = await orm
            .select()
            .from(branches)
            .where(eq(branches.slug, normalized))
            .limit(1);

          if (!branch) {
            throw new NotFoundError(`Branch '${normalized}' not found`);
          }

          const rows = await orm
            .select({
              semester: subjectOfferings.semester,
              slug: subjects.slug,
              code: subjects.code,
              title: subjects.title,
              canonicalBranchSlug: subjects.canonicalBranchSlug,
              canonicalSemester: subjects.canonicalSemester,
              groupTag: subjects.groupTag,
              isElective: subjects.isElective,
              credits: subjects.credits,
              papersChecked: subjects.papersChecked,
              repeatRatePercent: subjects.repeatRatePercent,
              lastVerifiedAt: subjects.lastVerifiedAt,
            })
            .from(subjectOfferings)
            .innerJoin(subjects, eq(subjectOfferings.subjectId, subjects.id))
            .where(
              and(eq(subjectOfferings.branchSlug, normalized), eq(subjects.status, 'published')),
            )
            .orderBy(asc(subjectOfferings.semester), asc(subjects.code));

          const bySemester = new Map<number, SubjectListItem[]>();
          for (const row of rows) {
            const list = bySemester.get(row.semester) ?? [];
            list.push(toSubjectListItem(row));
            bySemester.set(row.semester, list);
          }

          const semesters = Array.from(bySemester.entries())
            .sort(([a], [b]) => a - b)
            .map(([semester, list]) => ({ semester, subjects: list }));

          return {
            branch: {
              slug: branch.slug,
              code: branch.code,
              name: branch.name,
              sortOrder: branch.sortOrder,
              isCanonicalFirstYear: branch.isCanonicalFirstYear,
            },
            semesters,
          };
        },
      );
    },

    async getSemesterDetail(branchSlug, semester) {
      const normalized = branchSlug.trim().toLowerCase();
      return withCache(
        redis,
        CACHE_KEYS.semesterDetail(normalized, semester),
        CACHE_TTL_SECONDS.semesterDetail,
        async () => {
          const [branch] = await orm
            .select()
            .from(branches)
            .where(eq(branches.slug, normalized))
            .limit(1);

          if (!branch) {
            throw new NotFoundError(`Branch '${normalized}' not found`);
          }

          const rows = await orm
            .select({
              slug: subjects.slug,
              code: subjects.code,
              title: subjects.title,
              canonicalBranchSlug: subjects.canonicalBranchSlug,
              canonicalSemester: subjects.canonicalSemester,
              groupTag: subjects.groupTag,
              isElective: subjects.isElective,
              credits: subjects.credits,
              papersChecked: subjects.papersChecked,
              repeatRatePercent: subjects.repeatRatePercent,
              lastVerifiedAt: subjects.lastVerifiedAt,
            })
            .from(subjectOfferings)
            .innerJoin(subjects, eq(subjectOfferings.subjectId, subjects.id))
            .where(
              and(
                eq(subjectOfferings.branchSlug, normalized),
                eq(subjectOfferings.semester, semester),
                eq(subjects.status, 'published'),
              ),
            )
            .orderBy(asc(subjects.code));

          const mapped = rows.map(toSubjectListItem);
          const totalCredits = mapped.reduce((sum, item) => sum + item.credits, 0);

          return {
            branch: {
              slug: branch.slug,
              code: branch.code,
              name: branch.name,
              isCanonicalFirstYear: branch.isCanonicalFirstYear,
            },
            semester,
            scheme: {
              totalCredits,
              subjectCount: mapped.length,
            },
            subjects: mapped,
          };
        },
      );
    },

    async getSubjectBySlug(slug) {
      const normalized = slug.trim().toLowerCase();
      return withCache(
        redis,
        CACHE_KEYS.subjectDetail(normalized),
        CACHE_TTL_SECONDS.subjectDetail,
        async () => {
          const [subject] = await orm
            .select()
            .from(subjects)
            .where(and(eq(subjects.slug, normalized), eq(subjects.status, 'published')))
            .limit(1);

          if (!subject) {
            throw new NotFoundError(`Subject '${normalized}' not found`);
          }

          const [unitRows, questionRows, paperRows, diagramRows, revisionRows, siblingRows] =
            await Promise.all([
              orm
                .select()
                .from(unitWeightages)
                .where(eq(unitWeightages.subjectId, subject.id))
                .orderBy(asc(unitWeightages.unitNumber)),
              orm
                .select()
                .from(questions)
                .where(and(eq(questions.subjectId, subject.id), eq(questions.isActive, true)))
                .orderBy(desc(questions.askedCount), asc(questions.sortOrder)),
              orm
                .select()
                .from(pyqPapers)
                .where(and(eq(pyqPapers.subjectId, subject.id), eq(pyqPapers.status, 'published')))
                .orderBy(desc(pyqPapers.year), desc(pyqPapers.sessionSlug)),
              orm
                .select()
                .from(diagrams)
                .where(eq(diagrams.subjectId, subject.id))
                .orderBy(asc(diagrams.sortOrder)),
              orm
                .select()
                .from(revisionBlocks)
                .where(eq(revisionBlocks.subjectId, subject.id))
                .orderBy(asc(revisionBlocks.unitNumber), asc(revisionBlocks.sortOrder)),
              orm
                .select({
                  slug: subjects.slug,
                  code: subjects.code,
                  title: subjects.title,
                  papersChecked: subjects.papersChecked,
                  repeatRatePercent: subjects.repeatRatePercent,
                })
                .from(subjects)
                .where(
                  and(
                    eq(subjects.canonicalBranchSlug, subject.canonicalBranchSlug),
                    eq(subjects.canonicalSemester, subject.canonicalSemester),
                    eq(subjects.status, 'published'),
                  ),
                )
                .orderBy(asc(subjects.code)),
            ]);

          const paperIds = paperRows.map((p) => p.id);
          const solvedRows =
            paperIds.length > 0
              ? await orm
                  .select()
                  .from(pyqSolvedItems)
                  .where(inArray(pyqSolvedItems.paperId, paperIds))
                  .orderBy(asc(pyqSolvedItems.sortOrder))
              : [];

          const mapDiagram = (row: (typeof diagramRows)[number]) => ({
            id: row.id,
            title: row.title,
            caption: row.caption,
            alt: row.alt,
            publicUrl: row.publicUrl,
            svgMarkup: row.svgMarkup,
            renderMode: row.renderMode,
            aspectRatio: row.aspectRatio,
            sortOrder: row.sortOrder,
          });

          const diagramsByQuestion = new Map<string, ReturnType<typeof mapDiagram>[]>();
          const diagramsBySolvedItem = new Map<string, ReturnType<typeof mapDiagram>[]>();

          for (const d of diagramRows) {
            if (d.questionId) {
              const list = diagramsByQuestion.get(d.questionId) ?? [];
              list.push(mapDiagram(d));
              diagramsByQuestion.set(d.questionId, list);
            }
            if (d.pyqSolvedItemId) {
              const list = diagramsBySolvedItem.get(d.pyqSolvedItemId) ?? [];
              list.push(mapDiagram(d));
              diagramsBySolvedItem.set(d.pyqSolvedItemId, list);
            }
          }

          const solvedByPaper = new Map<string, typeof solvedRows>();
          for (const item of solvedRows) {
            const list = solvedByPaper.get(item.paperId) ?? [];
            list.push(item);
            solvedByPaper.set(item.paperId, list);
          }

          const effectiveUnitRows = deriveUnitWeightagesFromQuestions(unitRows, questionRows);

          return {
            subject: {
              id: subject.id,
              slug: subject.slug,
              code: subject.code,
              title: subject.title,
              canonicalBranchSlug: subject.canonicalBranchSlug,
              canonicalSemester: subject.canonicalSemester,
              groupTag: subject.groupTag,
              isElective: subject.isElective,
              electiveGroup: subject.electiveGroup,
              credits: subject.credits,
              schemeTheoryMarks: subject.schemeTheoryMarks,
              schemeMidSemMarks: subject.schemeMidSemMarks,
              schemeQuizMarks: subject.schemeQuizMarks,
              papersChecked: subject.papersChecked,
              repeatRatePercent: subject.repeatRatePercent,
              entitySummary: subject.entitySummary,
              lastVerifiedAt: subject.lastVerifiedAt ? subject.lastVerifiedAt.toISOString() : null,
              publishedAt: subject.publishedAt ? subject.publishedAt.toISOString() : null,
              updatedAt: subject.updatedAt.toISOString(),
            },
            unitWeightages: effectiveUnitRows.map((u) => ({
              id: u.id,
              unitNumber: u.unitNumber,
              title: u.title,
              marksAsked: u.marksAsked,
              weightPercent: u.weightPercent,
              repeatPercent: u.repeatPercent,
              estStudyMinutes: u.estStudyMinutes,
              mstTag: u.mstTag,
              syllabusTopics: u.syllabusTopics,
              highRepeatTopics: u.highRepeatTopics,
            })),
            questions: questionRows.map((q) => ({
              id: q.id,
              unitNumber: q.unitNumber,
              marks: q.marks,
              askedCount: q.askedCount,
              estMinutes: q.estMinutes,
              sessions: q.sessions,
              questionText: q.questionText,
              answerPoints: q.answerPoints,
              hinglishPoints: q.hinglishPoints,
              examFormulaOrKey: q.examFormulaOrKey,
              sortOrder: q.sortOrder,
              diagrams: diagramsByQuestion.get(q.id) ?? [],
            })),
            pyqPapers: paperRows.map((p) => ({
              id: p.id,
              sessionSlug: p.sessionSlug,
              sessionLabel: p.sessionLabel,
              year: p.year,
              paperCode: p.paperCode,
              pdfPublicUrl: p.pdfPublicUrl,
              pageImages: p.pageImages.map((img) => ({
                pageNumber: img.pageNumber,
                url: img.url,
                alt: img.alt,
                caption: img.caption,
              })),
              solvedItems: (solvedByPaper.get(p.id) ?? []).map((item) => ({
                id: item.id,
                qNo: item.qNo,
                unitNumber: item.unitNumber,
                marks: item.marks,
                questionText: item.questionText,
                solutionSteps: item.solutionSteps,
                examTip: item.examTip,
                sortOrder: item.sortOrder,
                diagrams: diagramsBySolvedItem.get(item.id) ?? [],
              })),
            })),
            revisionBlocks: revisionRows.map((r) => ({
              id: r.id,
              unitNumber: r.unitNumber,
              heading: r.heading,
              bullets: r.bullets,
              formulas: r.formulas,
              sortOrder: r.sortOrder,
            })),
            siblingSubjects: siblingRows,
          };
        },
      );
    },

    async searchSubjects({ q, branch, limit }) {
      const pattern = `%${escapeLike(q)}%`;
      const qLower = q.toLowerCase();

      const matching = branch
        ? await orm
            .select({
              slug: subjects.slug,
              code: subjects.code,
              title: subjects.title,
              canonicalBranchSlug: subjects.canonicalBranchSlug,
              canonicalSemester: subjects.canonicalSemester,
              groupTag: subjects.groupTag,
              isElective: subjects.isElective,
              credits: subjects.credits,
              papersChecked: subjects.papersChecked,
              repeatRatePercent: subjects.repeatRatePercent,
              lastVerifiedAt: subjects.lastVerifiedAt,
            })
            .from(subjects)
            .innerJoin(subjectOfferings, eq(subjectOfferings.subjectId, subjects.id))
            .where(
              and(
                eq(subjects.status, 'published'),
                eq(subjectOfferings.branchSlug, branch),
                or(ilike(subjects.code, pattern), ilike(subjects.title, pattern)),
              ),
            )
            .limit(limit * 2)
        : await orm
            .select({
              slug: subjects.slug,
              code: subjects.code,
              title: subjects.title,
              canonicalBranchSlug: subjects.canonicalBranchSlug,
              canonicalSemester: subjects.canonicalSemester,
              groupTag: subjects.groupTag,
              isElective: subjects.isElective,
              credits: subjects.credits,
              papersChecked: subjects.papersChecked,
              repeatRatePercent: subjects.repeatRatePercent,
              lastVerifiedAt: subjects.lastVerifiedAt,
            })
            .from(subjects)
            .where(
              and(
                eq(subjects.status, 'published'),
                or(ilike(subjects.code, pattern), ilike(subjects.title, pattern)),
              ),
            )
            .limit(limit * 2);

      const deduped = new Map<string, SubjectListItem>();
      for (const row of matching) {
        if (!deduped.has(row.slug)) {
          deduped.set(row.slug, toSubjectListItem(row));
        }
      }

      const rank = (item: SubjectListItem): number => {
        const code = item.code.toLowerCase();
        const title = item.title.toLowerCase();
        if (code === qLower) return 0;
        if (code.startsWith(qLower)) return 1;
        if (title.startsWith(qLower)) return 2;
        if (code.includes(qLower)) return 3;
        return 4;
      };

      const results = Array.from(deduped.values())
        .sort((a, b) => rank(a) - rank(b) || a.code.localeCompare(b.code))
        .slice(0, limit);

      return { query: q, results };
    },

    async getSitemapManifest() {
      return withCache(redis, CACHE_KEYS.sitemap, CACHE_TTL_SECONDS.sitemap, async () => {
        const [allBranches, publishedSubjects, offerings, publishedPyqs, notesRows] =
          await Promise.all([
            orm
              .select({ slug: branches.slug, code: branches.code, name: branches.name })
              .from(branches)
              .orderBy(asc(branches.sortOrder)),
            orm
              .select({
                id: subjects.id,
                slug: subjects.slug,
                code: subjects.code,
                title: subjects.title,
                canonicalBranchSlug: subjects.canonicalBranchSlug,
                canonicalSemester: subjects.canonicalSemester,
                updatedAt: subjects.updatedAt,
                lastVerifiedAt: subjects.lastVerifiedAt,
              })
              .from(subjects)
              .where(eq(subjects.status, 'published'))
              .orderBy(asc(subjects.canonicalBranchSlug), asc(subjects.canonicalSemester)),
            orm
              .select({
                branchSlug: subjectOfferings.branchSlug,
                semester: subjectOfferings.semester,
              })
              .from(subjectOfferings)
              .innerJoin(subjects, eq(subjectOfferings.subjectId, subjects.id))
              .where(eq(subjects.status, 'published')),
            orm
              .select({ subjectId: pyqPapers.subjectId })
              .from(pyqPapers)
              .where(eq(pyqPapers.status, 'published')),
            orm.select({ subjectId: revisionBlocks.subjectId }).from(revisionBlocks),
          ]);

        const semesterSet = new Set<string>();
        const semesters: Array<{ branchSlug: string; semester: number }> = [];
        for (const o of offerings) {
          const key = `${o.branchSlug}:${o.semester}`;
          if (!semesterSet.has(key)) {
            semesterSet.add(key);
            semesters.push({ branchSlug: o.branchSlug, semester: o.semester });
          }
        }
        semesters.sort(
          (a, b) => a.branchSlug.localeCompare(b.branchSlug) || a.semester - b.semester,
        );

        const pyqSet = new Set(publishedPyqs.map((r) => r.subjectId));
        const notesSet = new Set(notesRows.map((r) => r.subjectId));

        return {
          branches: allBranches,
          semesters,
          subjects: publishedSubjects.map((s) => ({
            slug: s.slug,
            code: s.code,
            title: s.title,
            canonicalBranchSlug: s.canonicalBranchSlug,
            canonicalSemester: s.canonicalSemester,
            updatedAt: s.updatedAt.toISOString(),
            lastVerifiedAt: s.lastVerifiedAt ? s.lastVerifiedAt.toISOString() : null,
            hasPyqs: pyqSet.has(s.id),
            hasNotes: notesSet.has(s.id),
          })),
        };
      });
    },
  };
}
