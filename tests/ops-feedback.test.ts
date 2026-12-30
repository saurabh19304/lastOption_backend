import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '@/app';
import { loadEnv } from '@/config/env';
import { sha256Hex } from '@/lib/crypto';
import { createMailer } from '@/lib/mailer';
import type { AdminFeedbackService } from '@/modules/admin-feedback/admin-feedback.service';
import type { AdminOpsService } from '@/modules/admin-ops/admin-ops.service';
import { ADMIN_SESSION_COOKIE } from '@/modules/auth/auth.constants';
import type { AdminRole } from '@/modules/auth/auth.schema';
import type { AuthService } from '@/modules/auth/auth.service';
import { ALL_ADMIN_PERMISSIONS, ROLE_PERMISSION_PRESETS } from '@/modules/auth/permissions';
import type { FeedbackService } from '@/modules/feedback/feedback.service';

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
    TRUST_PROXY_HOPS: '1',
  });
}

function makeFakeAuthService(roleByToken: Record<string, AdminRole>): AuthService {
  return {
    async loginAdmin() {
      throw new Error('Not used');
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
                ? ['overview.view', 'feedback.read', 'feedback.manage', 'ops.audit']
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
      throw new Error('Not used');
    },
    async changeOwnPassword() {
      throw new Error('Not used');
    },
  };
}

function makeFixtures(cookieSecret: string) {
  const stored: Array<{ id: string; category: string; ipHash: string; message: string }> = [];

  const feedbackService: FeedbackService = {
    async submitFeedback(input, meta) {
      if (input.website && input.website.trim().length > 0) {
        return { id: randomUUID(), accepted: true };
      }
      const id = randomUUID();
      stored.push({
        id,
        category: input.category,
        ipHash: sha256Hex(`${cookieSecret}:${meta.ipAddress ?? 'unknown'}`),
        message: input.message,
      });
      return { id, accepted: true };
    },
    async submitContact(input, meta) {
      if (input.website && input.website.trim().length > 0) {
        return { id: randomUUID(), accepted: true };
      }
      const id = randomUUID();
      stored.push({
        id,
        category: 'contact',
        ipHash: sha256Hex(`${cookieSecret}:${meta.ipAddress ?? 'unknown'}`),
        message: `[${input.name}] ${input.subject}\n\n${input.message}`,
      });
      return { id, accepted: true };
    },
  };

  const adminFeedbackService: AdminFeedbackService = {
    listFeedback: vi.fn(async () => ({
      items: [],
      pagination: { page: 1, limit: 25, total: 0, totalPages: 1 },
      counts: { open: 0, resolved: 0, dismissed: 0 },
    })),
    updateFeedback: vi.fn(async (id, patch) => ({
      item: { id, status: patch.status ?? 'resolved', adminNote: patch.adminNote ?? null },
    })),
    deleteFeedback: vi.fn(async () => {}),
  };

  const adminOpsService: AdminOpsService = {
    getOverview: vi.fn(async () => ({
      kpis: {
        totalSubjects: 2,
        publishedSubjects: 2,
        draftSubjects: 0,
        totalQuestions: 2,
        totalDiagrams: 1,
        publishedPyqPapers: 1,
        openFeedbackCount: 0,
        pendingMediaCount: 0,
      },
      branchCoverage: [],
      readinessQueue: [],
    })),
    listAuditLogs: vi.fn(async () => ({
      items: [],
      pagination: { page: 1, limit: 30, total: 0, totalPages: 1 },
    })),
    triggerRevalidate: vi.fn(async (body) => ({
      ok: true,
      cacheCleared: body.clearCatalogCache,
      revalidation: { sent: true, statusCode: 200 },
    })),
  };

  return { stored, feedbackService, adminFeedbackService, adminOpsService };
}

describe('Phase 6 feedback, admin-feedback & admin-ops', () => {
  it('POST /v1/public/feedback returns 201, hashes IP, and validates short messages', async () => {
    const env = makeTestEnv();
    const fixtures = makeFixtures(env.COOKIE_SECRET);
    const app = await buildApp({
      env,
      authService: makeFakeAuthService({}),
      ...fixtures,
      skipExternalConnections: true,
    });
    try {
      const bad = await app.inject({
        method: 'POST',
        url: '/v1/public/feedback',
        payload: { category: 'bug', message: 'short' },
      });
      expect(bad.statusCode).toBe(400);
      expect(bad.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_ERROR');

      const ok = await app.inject({
        method: 'POST',
        url: '/v1/public/feedback',
        payload: {
          category: 'wrong-answer',
          subjectCode: 'cs-701',
          message: 'Question 2 answer has a typo in the diagram label.',
        },
      });
      expect(ok.statusCode).toBe(201);
      expect(ok.json<{ accepted: boolean }>().accepted).toBe(true);
      expect(fixtures.stored).toHaveLength(1);
      expect(fixtures.stored[0]?.ipHash).toHaveLength(64);
      expect(fixtures.stored[0]?.ipHash).not.toContain('127.0.0.1');
    } finally {
      await app.close();
    }
  });

  it('silently accepts honeypot spam without persisting', async () => {
    const env = makeTestEnv();
    const fixtures = makeFixtures(env.COOKIE_SECRET);
    const app = await buildApp({
      env,
      authService: makeFakeAuthService({}),
      ...fixtures,
      skipExternalConnections: true,
    });
    try {
      const spam = await app.inject({
        method: 'POST',
        url: '/v1/public/feedback',
        payload: {
          category: 'bug',
          message: 'Buy cheap backlinks from my spam site right now!',
          website: 'http://spam.bot',
        },
      });
      expect(spam.statusCode).toBe(201);
      expect(spam.json<{ accepted: boolean }>().accepted).toBe(true);
      expect(fixtures.stored).toHaveLength(0);
    } finally {
      await app.close();
    }
  });

  it('enforces 5 req / 1 hour rate limit on POST /v1/public/contact', async () => {
    const env = makeTestEnv();
    const fixtures = makeFixtures(env.COOKIE_SECRET);
    const app = await buildApp({
      env,
      authService: makeFakeAuthService({}),
      ...fixtures,
      skipExternalConnections: true,
    });
    const payload = {
      name: 'Student Name',
      email: 'student@example.com',
      subject: 'Need CS-601 PYQs',
      message: 'Please add Dec 2024 scanned paper for CS-601.',
    };
    try {
      for (let i = 0; i < 5; i += 1) {
        expect(
          (await app.inject({ method: 'POST', url: '/v1/public/contact', payload })).statusCode,
        ).toBe(201);
      }
      const sixth = await app.inject({ method: 'POST', url: '/v1/public/contact', payload });
      expect(sixth.statusCode).toBe(429);
      expect(sixth.json<{ error: { code: string } }>().error.code).toBe('RATE_LIMITED');
    } finally {
      await app.close();
    }
  });

  it('returns 401 for unauthenticated admin-feedback and admin-ops requests', async () => {
    const env = makeTestEnv();
    const fixtures = makeFixtures(env.COOKIE_SECRET);
    const app = await buildApp({
      env,
      authService: makeFakeAuthService({}),
      ...fixtures,
      skipExternalConnections: true,
    });
    try {
      expect((await app.inject({ method: 'GET', url: '/v1/admin/feedback' })).statusCode).toBe(401);
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: '/v1/admin/feedback/cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            payload: {},
          })
        ).statusCode,
      ).toBe(401);
      expect((await app.inject({ method: 'GET', url: '/v1/admin/ops/overview' })).statusCode).toBe(
        401,
      );
    } finally {
      await app.close();
    }
  });

  it('enforces RBAC on admin-feedback and admin-ops (editor vs founder)', async () => {
    const env = makeTestEnv();
    const fixtures = makeFixtures(env.COOKIE_SECRET);
    const app = await buildApp({
      env,
      authService: makeFakeAuthService({
        'editor-tok': 'editor',
        'founder-tok': 'founder',
      }),
      ...fixtures,
      skipExternalConnections: true,
    });
    const editorCookie = `${ADMIN_SESSION_COOKIE}=editor-tok`;
    const founderCookie = `${ADMIN_SESSION_COOKIE}=founder-tok`;

    try {
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/v1/admin/feedback',
            headers: { cookie: editorCookie },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: '/v1/admin/feedback/cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            headers: { cookie: editorCookie },
            payload: { status: 'resolved', adminNote: 'Fixed diagram label' },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/v1/admin/ops/overview',
            headers: { cookie: editorCookie },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/v1/admin/ops/audit-logs',
            headers: { cookie: editorCookie },
          })
        ).statusCode,
      ).toBe(200);

      expect(
        (
          await app.inject({
            method: 'DELETE',
            url: '/v1/admin/feedback/cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            headers: { cookie: editorCookie },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/v1/admin/ops/revalidate',
            headers: { cookie: editorCookie },
            payload: { tags: ['catalog'], clearCatalogCache: true },
          })
        ).statusCode,
      ).toBe(404);

      expect(
        (
          await app.inject({
            method: 'DELETE',
            url: '/v1/admin/feedback/cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            headers: { cookie: founderCookie },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/v1/admin/ops/revalidate',
            headers: { cookie: founderCookie },
            payload: { tags: ['catalog'], clearCatalogCache: true },
          })
        ).statusCode,
      ).toBe(200);
    } finally {
      await app.close();
    }
  });
});

describe('createMailer', () => {
  it('gracefully skips when RESEND_API_KEY is unset', async () => {
    const logger = { warn: vi.fn() };
    const mailer = createMailer(
      { RESEND_API_KEY: undefined, CONTACT_INBOX_EMAIL: undefined },
      logger,
    );
    const result = await mailer.notifyFeedback({
      id: 'fb-1',
      category: 'bug',
      message: 'Something broke',
    });
    expect(result).toEqual({ sent: false, skipped: true });
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
