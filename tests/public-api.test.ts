import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '@/app';
import { loadEnv } from '@/config/env';
import { type CacheClient, withCache } from '@/lib/cache';
import { NotFoundError } from '@/lib/errors';
import type { SubjectDetailResponse } from '@/modules/catalog/catalog.schema';
import type { CatalogService } from '@/modules/catalog/catalog.service';
import type { ListingsService } from '@/modules/listings/listings.service';
import type { UtilitiesService } from '@/modules/utilities/utilities.service';

function makeTestEnv() {
  return loadEnv({
    NODE_ENV: 'test',
    PORT: '4000',
    HOST: '127.0.0.1',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'postgresql://lastoption:lastoption@localhost:5432/lastoption',
    REDIS_URL: 'redis://localhost:6379',
    COOKIE_SECRET: 'test-cookie-secret-that-is-over-32-chars',
    CORS_ORIGINS: 'http://localhost:3000,http://localhost:3001',
    INTERNAL_SSR_API_KEY: 'test-internal-ssr-key',
    MAIN_SITE_REVALIDATE_SECRET: 'test-revalidate-secret',
    TRUST_PROXY_HOPS: '1',
  });
}

const SAMPLE_SUBJECT: SubjectDetailResponse = {
  subject: {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    slug: 'cs-701',
    code: 'CS-701',
    title: 'Compiler Design',
    canonicalBranchSlug: 'cse',
    canonicalSemester: 7,
    groupTag: null,
    isElective: false,
    electiveGroup: null,
    credits: 4,
    schemeTheoryMarks: 70,
    schemeMidSemMarks: 20,
    schemeQuizMarks: 10,
    papersChecked: 10,
    repeatRatePercent: 90,
    entitySummary: 'Compiler Design covers lexical analysis, parsing, and code generation.',
    lastVerifiedAt: '2026-12-22T00:00:00.000Z',
    publishedAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  },
  unitWeightages: [
    {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      unitNumber: 1,
      title: 'Lexical Analysis',
      marksAsked: 28,
      weightPercent: 25,
      repeatPercent: 90,
      estStudyMinutes: 45,
      mstTag: 'MST-1',
      syllabusTopics: ['Phases of a compiler'],
      highRepeatTopics: ['Phases of a compiler'],
    },
  ],
  questions: [
    {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      unitNumber: 1,
      marks: 14,
      askedCount: 7,
      estMinutes: 20,
      sessions: ['Dec 2024'],
      questionText: 'Explain phases of a compiler.',
      answerPoints: ['Lexical', 'Syntax'],
      hinglishPoints: ['Diagram banao'],
      examFormulaOrKey: null,
      sortOrder: 1,
      diagrams: [
        {
          id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          title: 'Compiler Phases',
          caption: 'Six sequential phases.',
          alt: 'Compiler phases diagram',
          publicUrl: null,
          svgMarkup: '<svg></svg>',
          renderMode: 'themed-svg',
          aspectRatio: '6/1',
          sortOrder: 1,
        },
      ],
    },
  ],
  pyqPapers: [
    {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      sessionSlug: 'dec-2024',
      sessionLabel: 'Dec 2024',
      year: 2024,
      paperCode: 'CS-701 (GS)',
      pdfPublicUrl: null,
      pageImages: [{ pageNumber: 1, alt: 'Page 1' }],
      solvedItems: [
        {
          id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
          qNo: 'Q1 (a)',
          unitNumber: 1,
          marks: 7,
          questionText: 'Define bootstrapping.',
          solutionSteps: ['Write T-diagram'],
          examTip: 'Label all arms.',
          sortOrder: 1,
          diagrams: [],
        },
      ],
    },
  ],
  revisionBlocks: [
    {
      id: '12345678-1234-4123-8123-123456789012',
      unitNumber: 1,
      heading: 'Key Tokens',
      bullets: ['Regex to NFA'],
      formulas: [],
      sortOrder: 1,
    },
  ],
  siblingSubjects: [
    {
      slug: 'cs-701',
      code: 'CS-701',
      title: 'Compiler Design',
      papersChecked: 10,
      repeatRatePercent: 90,
    },
  ],
};

function makeMockServices() {
  const catalogService: CatalogService = {
    async listUniversities() {
      return [
        {
          slug: 'rgpv',
          code: 'RGPV',
          name: 'Rajiv Gandhi Proudyogiki Vishwavidyalaya',
          city: 'Bhopal, MP',
          status: 'published',
          isDefault: true,
          sortOrder: 0,
          courseCount: 1,
          branchCount: 1,
          publishedSubjectCount: 1,
        },
      ];
    },
    async listCourses() {
      return [
        {
          slug: 'rgpv-btech',
          universitySlug: 'rgpv',
          code: 'B.Tech',
          name: 'Bachelor of Technology',
          termType: 'semester',
          totalTerms: 8,
          status: 'published',
          isDefault: true,
          sortOrder: 0,
          branchCount: 1,
        },
      ];
    },
    async listBranches() {
      return [
        {
          slug: 'cse',
          code: 'CSE',
          name: 'Computer Science & Engineering',
          sortOrder: 1,
          isCanonicalFirstYear: false,
          publishedSubjectCount: 1,
        },
      ];
    },
    async getBranchDetail(branchSlug) {
      if (branchSlug !== 'cse') {
        throw new NotFoundError(`Branch '${branchSlug}' not found`);
      }
      return {
        branch: {
          slug: 'cse',
          code: 'CSE',
          name: 'Computer Science & Engineering',
          sortOrder: 1,
          isCanonicalFirstYear: false,
        },
        semesters: [],
      };
    },
    async getSemesterDetail(branchSlug, semester) {
      if (branchSlug !== 'cse') {
        throw new NotFoundError(`Branch '${branchSlug}' not found`);
      }
      return {
        branch: {
          slug: 'cse',
          code: 'CSE',
          name: 'Computer Science & Engineering',
          isCanonicalFirstYear: false,
        },
        semester,
        scheme: { totalCredits: 4, subjectCount: 1 },
        subjects: [],
      };
    },
    async getSubjectBySlug(slug) {
      if (slug !== 'cs-701') {
        throw new NotFoundError(`Subject '${slug}' not found`);
      }
      return SAMPLE_SUBJECT;
    },
    async searchSubjects({ q }) {
      return {
        query: q,
        results: [
          {
            slug: 'cs-701',
            code: 'CS-701',
            title: 'Compiler Design',
            canonicalBranchSlug: 'cse',
            canonicalSemester: 7,
            groupTag: null,
            isElective: false,
            credits: 4,
            papersChecked: 10,
            repeatRatePercent: 90,
            lastVerifiedAt: '2026-12-22T00:00:00.000Z',
          },
        ],
      };
    },
    async getSitemapManifest() {
      return {
        branches: [{ slug: 'cse', code: 'CSE', name: 'Computer Science & Engineering' }],
        semesters: [{ branchSlug: 'cse', semester: 7 }],
        subjects: [
          {
            slug: 'cs-701',
            code: 'CS-701',
            title: 'Compiler Design',
            canonicalBranchSlug: 'cse',
            canonicalSemester: 7,
            updatedAt: '2026-12-22T00:00:00.000Z',
            lastVerifiedAt: '2026-12-22T00:00:00.000Z',
            hasPyqs: true,
            hasNotes: true,
          },
        ],
      };
    },
  };

  const listingsService: ListingsService = {
    async getListings() {
      return {
        popularNow: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            slot: 'popular_now',
            customBadge: '90% repeat',
            sortOrder: 1,
            subject: {
              slug: 'cs-701',
              code: 'CS-701',
              title: 'Compiler Design',
              canonicalBranchSlug: 'cse',
              canonicalSemester: 7,
              papersChecked: 10,
              repeatRatePercent: 90,
              lastVerifiedAt: '2026-12-22T00:00:00.000Z',
            },
          },
        ],
        recentlyIndexed: [],
        featuredHub: [],
      };
    },
  };

  const utilitiesService: UtilitiesService = {
    async getCgpaPresets({ branch, sem }) {
      return {
        branch,
        semester: sem,
        gradingRules: {
          scale: 10,
          percentageMultiplier: 10,
          distinctionMinCgpa: 7.5,
          firstDivisionMinCgpa: 6.5,
          passMinCgpa: 5.0,
        },
        totalCredits: 4,
        subjects: [
          {
            slug: 'cs-701',
            code: 'CS-701',
            title: 'Compiler Design',
            credits: 4,
            schemeTheoryMarks: 70,
            schemeMidSemMarks: 20,
            schemeQuizMarks: 10,
            isElective: false,
          },
        ],
      };
    },
    async getTimetable() {
      return {
        entries: [
          {
            id: '22222222-2222-4222-8222-222222222222',
            branchSlug: 'cse',
            semester: 7,
            subjectCode: 'CS-701',
            subjectTitle: 'Compiler Design',
            examDate: '2027-01-10T04:30:00.000Z',
            sessionTime: '10:00 AM - 01:00 PM',
            examCycle: 'Dec 2026',
            subjectSlug: 'cs-701',
            canonicalBranchSlug: 'cse',
            canonicalSemester: 7,
          },
          {
            id: '33333333-3333-4333-8333-333333333333',
            branchSlug: 'cse',
            semester: 7,
            subjectCode: 'CS-702',
            subjectTitle: 'Distributed Systems',
            examDate: '2027-01-14T04:30:00.000Z',
            sessionTime: '10:00 AM - 01:00 PM',
            examCycle: 'Dec 2026',
            subjectSlug: null,
            canonicalBranchSlug: null,
            canonicalSemester: null,
          },
        ],
      };
    },
  };

  return { catalogService, listingsService, utilitiesService };
}

describe('Phase 4 public read API', () => {
  it('GET /v1/catalog/branches returns branches with Cache-Control header', async () => {
    const app = await buildApp({
      env: makeTestEnv(),
      ...makeMockServices(),
      skipExternalConnections: true,
    });
    try {
      const res = await app.inject({ method: 'GET', url: '/v1/catalog/branches' });
      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('public, max-age=60, stale-while-revalidate=300');
      const body = res.json<{ branches: Array<{ slug: string; publishedSubjectCount: number }> }>();
      expect(body.branches).toHaveLength(1);
      expect(body.branches[0]?.slug).toBe('cse');
    } finally {
      await app.close();
    }
  });

  it('GET /v1/catalog/subjects/:slug returns full payload and 404 for draft/unknown slugs', async () => {
    const app = await buildApp({
      env: makeTestEnv(),
      ...makeMockServices(),
      skipExternalConnections: true,
    });
    try {
      const ok = await app.inject({ method: 'GET', url: '/v1/catalog/subjects/cs-701' });
      expect(ok.statusCode).toBe(200);
      const body = ok.json<SubjectDetailResponse>();
      expect(body.subject.slug).toBe('cs-701');
      expect(body.unitWeightages).toHaveLength(1);
      expect(body.questions[0]?.diagrams).toHaveLength(1);
      expect(body.pyqPapers[0]?.solvedItems).toHaveLength(1);
      expect(body.revisionBlocks).toHaveLength(1);

      const missing = await app.inject({ method: 'GET', url: '/v1/catalog/subjects/draft-999' });
      expect(missing.statusCode).toBe(404);
      expect(missing.json<{ error: { code: string } }>().error.code).toBe('NOT_FOUND');
    } finally {
      await app.close();
    }
  });

  it('GET /v1/catalog/search validates query and returns matches', async () => {
    const app = await buildApp({
      env: makeTestEnv(),
      ...makeMockServices(),
      skipExternalConnections: true,
    });
    try {
      const empty = await app.inject({ method: 'GET', url: '/v1/catalog/search?q=' });
      expect(empty.statusCode).toBe(400);
      expect(empty.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_ERROR');

      const missing = await app.inject({ method: 'GET', url: '/v1/catalog/search' });
      expect(missing.statusCode).toBe(400);
      expect(missing.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_ERROR');

      const valid = await app.inject({ method: 'GET', url: '/v1/catalog/search?q=CS-701' });
      expect(valid.statusCode).toBe(200);
      expect(valid.json<{ results: Array<{ slug: string }> }>().results[0]?.slug).toBe('cs-701');
    } finally {
      await app.close();
    }
  });

  it('GET /v1/catalog/sitemap returns canonical published manifest', async () => {
    const app = await buildApp({
      env: makeTestEnv(),
      ...makeMockServices(),
      skipExternalConnections: true,
    });
    try {
      const res = await app.inject({ method: 'GET', url: '/v1/catalog/sitemap' });
      expect(res.statusCode).toBe(200);
      const body = res.json<{
        branches: unknown[];
        semesters: unknown[];
        subjects: Array<{ slug: string; hasPyqs: boolean; hasNotes: boolean }>;
      }>();
      expect(body.subjects[0]).toMatchObject({ slug: 'cs-701', hasPyqs: true, hasNotes: true });
    } finally {
      await app.close();
    }
  });

  it('GET /v1/listings returns grouped arrays', async () => {
    const app = await buildApp({
      env: makeTestEnv(),
      ...makeMockServices(),
      skipExternalConnections: true,
    });
    try {
      const res = await app.inject({ method: 'GET', url: '/v1/listings' });
      expect(res.statusCode).toBe(200);
      const body = res.json<{
        popularNow: unknown[];
        recentlyIndexed: unknown[];
        featuredHub: unknown[];
      }>();
      expect(body.popularNow).toHaveLength(1);
      expect(Array.isArray(body.recentlyIndexed)).toBe(true);
      expect(Array.isArray(body.featuredHub)).toBe(true);
    } finally {
      await app.close();
    }
  });

  it('GET /v1/utilities/cgpa-presets validates params and returns grading rules', async () => {
    const app = await buildApp({
      env: makeTestEnv(),
      ...makeMockServices(),
      skipExternalConnections: true,
    });
    try {
      const bad = await app.inject({ method: 'GET', url: '/v1/utilities/cgpa-presets' });
      expect(bad.statusCode).toBe(400);
      expect(bad.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_ERROR');

      const ok = await app.inject({
        method: 'GET',
        url: '/v1/utilities/cgpa-presets?branch=cse&sem=7',
      });
      expect(ok.statusCode).toBe(200);
      const body = ok.json<{ totalCredits: number; gradingRules: { scale: number } }>();
      expect(body.totalCredits).toBe(4);
      expect(body.gradingRules.scale).toBe(10);
    } finally {
      await app.close();
    }
  });

  it('GET /v1/utilities/timetable returns entries ordered chronologically', async () => {
    const app = await buildApp({
      env: makeTestEnv(),
      ...makeMockServices(),
      skipExternalConnections: true,
    });
    try {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/utilities/timetable?branch=cse&sem=7',
      });
      expect(res.statusCode).toBe(200);
      const body = res.json<{ entries: Array<{ examDate: string; subjectSlug: string | null }> }>();
      expect(body.entries).toHaveLength(2);
      expect(Date.parse(body.entries[0]?.examDate ?? '')).toBeLessThan(
        Date.parse(body.entries[1]?.examDate ?? ''),
      );
      expect(body.entries[0]?.subjectSlug).toBe('cs-701');
      expect(body.entries[1]?.subjectSlug).toBeNull();
    } finally {
      await app.close();
    }
  });
});

describe('withCache helper', () => {
  it('returns cached value on hit, populates on miss, and falls back on Redis error', async () => {
    const store = new Map<string, string>();
    const fakeRedis = {
      get: vi.fn(async (key: string) => store.get(key) ?? null),
      set: vi.fn(async (key: string, value: string) => {
        store.set(key, value);
        return 'OK';
      }),
      del: vi.fn(async (...keys: string[]) => {
        let count = 0;
        for (const k of keys) {
          if (store.delete(k)) count += 1;
        }
        return count;
      }),
    } as unknown as CacheClient;

    const fetcher = vi.fn(async () => ({ ok: true, count: 42 }));

    // Miss -> populates Redis
    const first = await withCache(fakeRedis, 'test:key', 60, fetcher);
    expect(first).toEqual({ ok: true, count: 42 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(store.has('test:key')).toBe(true);

    // Hit -> avoids calling fetcher again
    const second = await withCache(fakeRedis, 'test:key', 60, fetcher);
    expect(second).toEqual({ ok: true, count: 42 });
    expect(fetcher).toHaveBeenCalledTimes(1);

    // Redis failure -> falls back gracefully to fetcher
    const brokenRedis = {
      get: vi.fn(async () => {
        throw new Error('Redis connection lost');
      }),
      set: vi.fn(async () => {
        throw new Error('Redis connection lost');
      }),
      del: vi.fn(async () => {
        throw new Error('Redis connection lost');
      }),
    } as unknown as CacheClient;

    const fallback = await withCache(brokenRedis, 'test:key', 60, fetcher);
    expect(fallback).toEqual({ ok: true, count: 42 });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
