import { and, asc, eq, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '@/db/schema';
import { examTimetableEntries, subjectOfferings, subjects } from '@/db/schema';
import { CACHE_KEYS, CACHE_TTL_SECONDS, type CacheClient, withCache } from '@/lib/cache';
import type { CgpaPresetsResponse, TimetableResponse } from './utilities.schema';

export interface UtilitiesServiceDeps {
  orm: PostgresJsDatabase<typeof schema>;
  redis: CacheClient;
}

export interface UtilitiesService {
  getCgpaPresets: (input: { branch: string; sem: number }) => Promise<CgpaPresetsResponse>;
  getTimetable: (input: { branch?: string; sem?: number }) => Promise<TimetableResponse>;
}

const RGPV_GRADING_RULES = {
  scale: 10,
  percentageMultiplier: 10,
  distinctionMinCgpa: 7.5,
  firstDivisionMinCgpa: 6.5,
  passMinCgpa: 5.0,
} as const;

export function createUtilitiesService(deps: UtilitiesServiceDeps): UtilitiesService {
  const { orm, redis } = deps;

  return {
    async getCgpaPresets({ branch, sem }) {
      return withCache(
        redis,
        CACHE_KEYS.cgpaPresets(branch, sem),
        CACHE_TTL_SECONDS.cgpaPresets,
        async () => {
          const rows = await orm
            .select({
              slug: subjects.slug,
              code: subjects.code,
              title: subjects.title,
              credits: subjects.credits,
              schemeTheoryMarks: subjects.schemeTheoryMarks,
              schemeMidSemMarks: subjects.schemeMidSemMarks,
              schemeQuizMarks: subjects.schemeQuizMarks,
              isElective: subjects.isElective,
            })
            .from(subjectOfferings)
            .innerJoin(subjects, eq(subjectOfferings.subjectId, subjects.id))
            .where(
              and(
                eq(subjectOfferings.branchSlug, branch),
                eq(subjectOfferings.semester, sem),
                eq(subjects.status, 'published'),
              ),
            )
            .orderBy(asc(subjects.code));

          const totalCredits = rows.reduce((sum, item) => sum + item.credits, 0);

          return {
            branch,
            semester: sem,
            gradingRules: { ...RGPV_GRADING_RULES },
            totalCredits,
            subjects: rows,
          };
        },
      );
    },

    async getTimetable({ branch, sem }) {
      return withCache(
        redis,
        CACHE_KEYS.timetable(branch, sem),
        CACHE_TTL_SECONDS.timetable,
        async () => {
          const conditions: SQL[] = [eq(examTimetableEntries.isActive, true)];
          if (branch) {
            conditions.push(eq(examTimetableEntries.branchSlug, branch));
          }
          if (sem !== undefined) {
            conditions.push(eq(examTimetableEntries.semester, sem));
          }

          const rows = await orm
            .select({
              id: examTimetableEntries.id,
              branchSlug: examTimetableEntries.branchSlug,
              semester: examTimetableEntries.semester,
              subjectCode: examTimetableEntries.subjectCode,
              subjectTitle: examTimetableEntries.subjectTitle,
              examDate: examTimetableEntries.examDate,
              sessionTime: examTimetableEntries.sessionTime,
              examCycle: examTimetableEntries.examCycle,
              subjectSlug: subjects.slug,
              canonicalBranchSlug: subjects.canonicalBranchSlug,
              canonicalSemester: subjects.canonicalSemester,
              subjectStatus: subjects.status,
            })
            .from(examTimetableEntries)
            .leftJoin(subjects, eq(examTimetableEntries.subjectId, subjects.id))
            .where(and(...conditions))
            .orderBy(asc(examTimetableEntries.examDate));

          return {
            entries: rows.map((row) => {
              const isPublished = row.subjectStatus === 'published';
              return {
                id: row.id,
                branchSlug: row.branchSlug,
                semester: row.semester,
                subjectCode: row.subjectCode,
                subjectTitle: row.subjectTitle,
                examDate: row.examDate.toISOString(),
                sessionTime: row.sessionTime,
                examCycle: row.examCycle,
                subjectSlug: isPublished ? row.subjectSlug : null,
                canonicalBranchSlug: isPublished ? row.canonicalBranchSlug : null,
                canonicalSemester: isPublished ? row.canonicalSemester : null,
              };
            }),
          };
        },
      );
    },
  };
}
