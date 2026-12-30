import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '@/app';
import { loadEnv } from '@/config/env';
import { signHmacSha256 } from '@/lib/crypto';
import { createRevalidator } from '@/lib/revalidate';
import type { AdminContentService } from '@/modules/admin-content/admin-content.service';
import type { AdminImportService } from '@/modules/admin-import/admin-import.service';
import type { AdminMediaService } from '@/modules/admin-media/admin-media.service';
import { ADMIN_SESSION_COOKIE } from '@/modules/auth/auth.constants';
import type { AdminRole } from '@/modules/auth/auth.schema';
import type { AuthService } from '@/modules/auth/auth.service';
import { ALL_ADMIN_PERMISSIONS, ROLE_PERMISSION_PRESETS } from '@/modules/auth/permissions';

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
    MAIN_SITE_REVALIDATE_SECRET: 'test-revalidate-secret-123',
    MAIN_SITE_REVALIDATE_URL: 'https://lastoption.in/api/revalidate',
    TRUST_PROXY_HOPS: '1',
  });
}

function makeFakeAuthService(roleByToken: Record<string, AdminRole>): AuthService {
  return {
    async loginAdmin() {
      throw new Error('Not used in admin API tests');
    },
    async resolveAdminSession(rawToken) {
      const role = roleByToken[rawToken];
      if (!role) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        user: {
          id:
            role === 'founder'
              ? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
              : 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          email: `${role}@lastoption.in`,
          name: role,
          role,
          permissions:
            role === 'founder'
              ? [...ALL_ADMIN_PERMISSIONS]
              : role === 'editor'
                ? [
                    'subjects.read',
                    'subjects.write',
                    'subjects.publish',
                    'media.read',
                    'media.upload',
                  ]
                : [...ROLE_PERMISSION_PRESETS[role]],
          mustChangePassword: false,
        },
      };
    },
    async logoutSession() {},
    async logoutAllSessions() {},
    async listActiveSessions() {
      return [];
    },
    async revokeSessionById() {},
    async updateOwnProfile() {
      throw new Error('Not used in admin API tests');
    },
    async changeOwnPassword() {
      throw new Error('Not used in admin API tests');
    },
  };
}

function makeMockAdminServices() {
  const revalidateSpy = vi.fn(async (_input: unknown) => ({ sent: true, statusCode: 200 }));
  const cacheInvalidateSpy = vi.fn(async (_keys: string[]) => {});

  const adminContentService: AdminContentService = {
    listSubjects: vi.fn(async () => ({ page: 1, limit: 25, total: 0, items: [] })),
    getSubjectDetail: vi.fn(async (slug) => ({ subject: { slug } })),
    createSubject: vi.fn(async (input) => ({
      subject: { ...input, id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', status: 'draft' },
    })),
    updateSubject: vi.fn(async (slug, patch) => ({ subject: { slug, ...patch } })),
    setSubjectStatus: vi.fn(async (slug, status) => {
      if (status === 'published') {
        await cacheInvalidateSpy([`cat:subject:${slug}`, 'cat:sitemap', 'cat:listings']);
        await revalidateSpy({ tags: ['catalog', `subject:${slug}`] });
      }
      return { subject: { slug, status } };
    }),
    deleteSubject: vi.fn(async () => {}),
    replaceSubjectOfferings: vi.fn(async (_slug, offerings) => ({ offerings })),
    replaceUnitWeightages: vi.fn(async (_slug, units) => ({ unitWeightages: units })),
    createQuestion: vi.fn(async (_slug, input) => ({ question: input })),
    updateQuestion: vi.fn(async (_slug, id, patch) => ({ question: { id, ...patch } })),
    deleteQuestion: vi.fn(async () => {}),
    createDiagram: vi.fn(async (_slug, input) => ({ diagram: input })),
    updateDiagram: vi.fn(async (_slug, id, patch) => ({ diagram: { id, ...patch } })),
    deleteDiagram: vi.fn(async () => {}),
    createPyqPaper: vi.fn(async (_slug, input) => ({ paper: input })),
    updatePyqPaper: vi.fn(async (_slug, id, patch) => ({ paper: { id, ...patch } })),
    deletePyqPaper: vi.fn(async () => {}),
    createPyqSolvedItem: vi.fn(async (_slug, _paperId, input) => ({ item: input })),
    updatePyqSolvedItem: vi.fn(async (_slug, _paperId, id, patch) => ({ item: { id, ...patch } })),
    deletePyqSolvedItem: vi.fn(async () => {}),
    replaceRevisionBlocks: vi.fn(async (_slug, blocks) => ({ revisionBlocks: blocks })),
    listFeaturedListings: vi.fn(async () => ({ items: [] })),
    replaceFeaturedListingSlot: vi.fn(async (slot, items) => ({ slot, items })),
    listTimetableEntries: vi.fn(async () => ({ entries: [] })),
    createTimetableEntry: vi.fn(async (input) => ({ entry: input })),
    updateTimetableEntry: vi.fn(async (id, patch) => ({ entry: { id, ...patch } })),
    deleteTimetableEntry: vi.fn(async () => {}),
  };

  const adminMediaService: AdminMediaService = {
    listAssets: vi.fn(async () => ({ items: [] })),
    presignUpload: vi.fn(async (input) => ({
      assetId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      storageKey: `rgpv/${input.purpose}/general/mock.webp`,
      publicUrl: `https://cdn.lastoption.in/rgpv/${input.purpose}/general/mock.webp`,
      uploadUrl: 'https://r2.example.com/presigned-put',
      expiresInSeconds: 60,
    })),
    updateStatus: vi.fn(async (id, status) => ({ asset: { id, status } })),
    deleteAsset: vi.fn(async () => {}),
  };

  const adminImportService: AdminImportService = {
    importSubject: vi.fn(async (body, dryRun) => {
      const warnings: string[] = [];
      if (!body.subject.entitySummary) {
        warnings.push('subject.entitySummary is empty (recommended for SEO/GEO summaries).');
      }
      if (dryRun) {
        return {
          dryRun: true,
          valid: true,
          subjectSlug: body.subject.slug,
          summary: {
            offerings: body.offerings?.length ?? 0,
            unitWeightages: body.unitWeightages?.length ?? 0,
            questions: body.questions?.length ?? 0,
            diagrams: 0,
            pyqPapers: body.pyqPapers?.length ?? 0,
            solvedItems: 0,
            revisionBlocks: body.revisionBlocks?.length ?? 0,
          },
          warnings,
        };
      }
      return {
        dryRun: false,
        committed: true,
        subjectSlug: body.subject.slug,
        summary: {
          offerings: body.offerings?.length ?? 0,
          unitWeightages: body.unitWeightages?.length ?? 0,
          questions: body.questions?.length ?? 0,
          diagrams: 0,
          pyqPapers: body.pyqPapers?.length ?? 0,
          solvedItems: 0,
          revisionBlocks: body.revisionBlocks?.length ?? 0,
        },
        warnings,
      };
    }),
  };

  return {
    adminContentService,
    adminMediaService,
    adminImportService,
    revalidateSpy,
    cacheInvalidateSpy,
  };
}

describe('Phase 5 admin control plane', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated requests to admin endpoints with 401', async () => {
    const app = await buildApp({
      env: makeTestEnv(),
      authService: makeFakeAuthService({}),
      ...makeMockAdminServices(),
      skipExternalConnections: true,
    });
    try {
      expect((await app.inject({ method: 'GET', url: '/v1/admin/subjects' })).statusCode).toBe(401);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/v1/admin/media/presign',
            payload: { purpose: 'diagram', mimeType: 'image/webp', sizeBytes: 1024 },
          })
        ).statusCode,
      ).toBe(401);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/v1/admin/import/subject',
            payload: {},
          })
        ).statusCode,
      ).toBe(401);
    } finally {
      await app.close();
    }
  });

  it('allows editor to create/publish but restricts deletes to founder only', async () => {
    const mocks = makeMockAdminServices();
    const app = await buildApp({
      env: makeTestEnv(),
      authService: makeFakeAuthService({
        'editor-tok': 'editor',
        'founder-tok': 'founder',
      }),
      ...mocks,
      skipExternalConnections: true,
    });
    const editorCookie = `${ADMIN_SESSION_COOKIE}=editor-tok`;
    const founderCookie = `${ADMIN_SESSION_COOKIE}=founder-tok`;

    try {
      const created = await app.inject({
        method: 'POST',
        url: '/v1/admin/subjects',
        headers: { cookie: editorCookie },
        payload: {
          slug: 'cs-705',
          code: 'CS-705',
          title: 'Cloud Computing',
          canonicalBranchSlug: 'cse',
          canonicalSemester: 7,
        },
      });
      expect(created.statusCode).toBe(201);

      const published = await app.inject({
        method: 'PATCH',
        url: '/v1/admin/subjects/cs-705/status',
        headers: { cookie: editorCookie },
        payload: { status: 'published' },
      });
      expect(published.statusCode).toBe(200);
      expect(mocks.cacheInvalidateSpy).toHaveBeenCalledTimes(1);
      expect(mocks.revalidateSpy).toHaveBeenCalledTimes(1);

      const editorDelSubj = await app.inject({
        method: 'DELETE',
        url: '/v1/admin/subjects/cs-705',
        headers: { cookie: editorCookie },
      });
      expect(editorDelSubj.statusCode).toBe(403);
      expect(editorDelSubj.json<{ error: { code: string } }>().error.code).toBe('FORBIDDEN');

      const editorDelMedia = await app.inject({
        method: 'DELETE',
        url: '/v1/admin/media/dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        headers: { cookie: editorCookie },
      });
      expect(editorDelMedia.statusCode).toBe(403);

      const founderDelSubj = await app.inject({
        method: 'DELETE',
        url: '/v1/admin/subjects/cs-705',
        headers: { cookie: founderCookie },
      });
      expect(founderDelSubj.statusCode).toBe(200);

      const founderDelMedia = await app.inject({
        method: 'DELETE',
        url: '/v1/admin/media/dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        headers: { cookie: founderCookie },
      });
      expect(founderDelMedia.statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });

  it('rejects SVG and oversized media uploads, accepts valid image/webp', async () => {
    const app = await buildApp({
      env: makeTestEnv(),
      authService: makeFakeAuthService({ 'founder-tok': 'founder' }),
      ...makeMockAdminServices(),
      skipExternalConnections: true,
    });
    const cookie = `${ADMIN_SESSION_COOKIE}=founder-tok`;

    try {
      const svg = await app.inject({
        method: 'POST',
        url: '/v1/admin/media/presign',
        headers: { cookie },
        payload: { purpose: 'diagram', mimeType: 'image/svg+xml', sizeBytes: 1024 },
      });
      expect(svg.statusCode).toBe(400);

      const tooBig = await app.inject({
        method: 'POST',
        url: '/v1/admin/media/presign',
        headers: { cookie },
        payload: { purpose: 'pyq-scan', mimeType: 'image/webp', sizeBytes: 6 * 1024 * 1024 },
      });
      expect(tooBig.statusCode).toBe(400);

      const ok = await app.inject({
        method: 'POST',
        url: '/v1/admin/media/presign',
        headers: { cookie },
        payload: {
          purpose: 'diagram',
          mimeType: 'image/webp',
          sizeBytes: 2048,
          subjectSlug: 'cs-701',
        },
      });
      expect(ok.statusCode).toBe(201);
      const body = ok.json<{ assetId: string; uploadUrl: string; expiresInSeconds: number }>();
      expect(body.expiresInSeconds).toBe(60);
      expect(body.uploadUrl).toContain('presigned-put');
    } finally {
      await app.close();
    }
  });

  it('supports dryRun and commit modes on POST /v1/admin/import/subject', async () => {
    const app = await buildApp({
      env: makeTestEnv(),
      authService: makeFakeAuthService({ 'founder-tok': 'founder' }),
      ...makeMockAdminServices(),
      skipExternalConnections: true,
    });
    const cookie = `${ADMIN_SESSION_COOKIE}=founder-tok`;
    const payload = {
      mode: 'upsert',
      subject: {
        slug: 'cs-702',
        code: 'CS-702',
        title: 'Distributed Systems',
        canonicalBranchSlug: 'cse',
        canonicalSemester: 7,
      },
      questions: [],
    };

    try {
      const dry = await app.inject({
        method: 'POST',
        url: '/v1/admin/import/subject?dryRun=true',
        headers: { cookie },
        payload,
      });
      expect(dry.statusCode).toBe(200);
      const dryBody = dry.json<{ dryRun: boolean; valid: boolean; warnings: string[] }>();
      expect(dryBody.dryRun).toBe(true);
      expect(dryBody.valid).toBe(true);
      expect(dryBody.warnings.length).toBeGreaterThan(0);

      const commit = await app.inject({
        method: 'POST',
        url: '/v1/admin/import/subject?dryRun=false',
        headers: { cookie },
        payload,
      });
      expect(commit.statusCode).toBe(200);
      expect(commit.json<{ dryRun: boolean; committed: boolean }>().committed).toBe(true);
    } finally {
      await app.close();
    }
  });
});

describe('createRevalidator', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('signs webhook payload with HMAC-SHA256 and degrades gracefully on network failure', async () => {
    const logger = { warn: vi.fn() };
    const env = {
      MAIN_SITE_REVALIDATE_URL: 'https://lastoption.in/api/revalidate',
      MAIN_SITE_REVALIDATE_SECRET: 'super-secret-revalidate-key',
    };

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const revalidator = createRevalidator(env, logger);
    const result = await revalidator.revalidate({ tags: ['catalog'], paths: ['/'] });
    expect(result.sent).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const callInit = fetchSpy.mock.calls[0]?.[1];
    const headers = (callInit?.headers ?? {}) as Record<string, string>;
    const body = String(callInit?.body ?? '');
    const timestamp = headers['x-lastoption-timestamp'] ?? '';
    const expectedSig = signHmacSha256(env.MAIN_SITE_REVALIDATE_SECRET, `${timestamp}.${body}`);
    expect(headers['x-lastoption-signature']).toBe(expectedSig);

    // Network error must NOT throw
    fetchSpy.mockRejectedValueOnce(new Error('network down'));
    const failed = await revalidator.revalidate({ tags: ['catalog'] });
    expect(failed.sent).toBe(false);
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });
});
