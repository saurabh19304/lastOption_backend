import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '@/app';
import { loadEnv } from '@/config/env';
import { BadRequestError, ConflictError, UnauthorizedError } from '@/lib/errors';
import type {
  AccessUserItem,
  AdminAccessService,
} from '@/modules/admin-access/admin-access.service';
import type { AdminContentService } from '@/modules/admin-content/admin-content.service';
import type { AdminOpsService } from '@/modules/admin-ops/admin-ops.service';
import { ADMIN_SESSION_COOKIE } from '@/modules/auth/auth.constants';
import type { AdminSessionUser } from '@/modules/auth/auth.schema';
import type { AuthService } from '@/modules/auth/auth.service';
import {
  type AdminPermission,
  ALL_ADMIN_PERMISSIONS,
  PERMISSION_CATALOG,
  ROLE_PERMISSION_PRESETS,
  resolveEffectivePermissions,
} from '@/modules/auth/permissions';

function makeTestEnv() {
  return loadEnv({
    NODE_ENV: 'test',
    PORT: '4000',
    HOST: '127.0.0.1',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/testdb',
    REDIS_URL: 'redis://localhost:6379',
    COOKIE_SECRET: 'test-cookie-secret-at-least-32-chars-long',
    CORS_ORIGINS: 'http://localhost:3001',
    INTERNAL_SSR_API_KEY: 'test-internal-ssr-key-123',
    MAIN_SITE_REVALIDATE_SECRET: 'test-revalidate-secret-123',
    TRUST_PROXY_HOPS: '1',
  });
}

describe('Phase 7 granular silent RBAC, /v1/admin/access & self-service account', () => {
  const founderId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const limitedId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const limitedToken = 'limited-token';
  const founderToken = 'founder-token';

  const accounts = new Map<
    string,
    AdminSessionUser & { password: string; isActive: boolean; createdAt: string }
  >([
    [
      founderId,
      {
        id: founderId,
        email: 'founder@lastoption.in',
        name: 'Founder',
        role: 'founder',
        permissions: [...ALL_ADMIN_PERMISSIONS],
        mustChangePassword: false,
        password: 'founder-password-123',
        isActive: true,
        createdAt: new Date().toISOString(),
      },
    ],
    [
      limitedId,
      {
        id: limitedId,
        email: 'writer@lastoption.in',
        name: 'Writer',
        role: 'editor',
        permissions: ['subjects.read', 'subjects.write'],
        mustChangePassword: true,
        password: 'initial-password-123',
        isActive: true,
        createdAt: new Date().toISOString(),
      },
    ],
  ]);

  const tokenToUserId: Record<string, string> = {
    [founderToken]: founderId,
    [limitedToken]: limitedId,
  };

  const authService: AuthService = {
    async loginAdmin() {
      throw new Error('Not used');
    },
    async resolveAdminSession(rawToken) {
      const userId = tokenToUserId[rawToken];
      if (!userId) return null;
      const acct = accounts.get(userId);
      if (!acct?.isActive) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        user: {
          id: acct.id,
          email: acct.email,
          name: acct.name,
          role: acct.role,
          permissions: resolveEffectivePermissions(acct.role, acct.permissions),
          mustChangePassword: acct.mustChangePassword,
        },
      };
    },
    async logoutSession() {},
    async logoutAllSessions() {},
    async listActiveSessions() {
      return [];
    },
    async revokeSessionById() {},
    async updateOwnProfile({ userId, name, email, currentPassword }) {
      const acct = accounts.get(userId);
      if (!acct) throw new Error('Missing');
      if (email && email !== acct.email) {
        if (!currentPassword || currentPassword !== acct.password) {
          throw new UnauthorizedError('Current password is required to change login email');
        }
        for (const other of accounts.values()) {
          if (other.id !== userId && other.email === email) {
            throw new ConflictError('Email is already in use');
          }
        }
        acct.email = email;
      }
      if (name) acct.name = name;
      return {
        id: acct.id,
        email: acct.email,
        name: acct.name,
        role: acct.role,
        permissions: resolveEffectivePermissions(acct.role, acct.permissions),
        mustChangePassword: acct.mustChangePassword,
      };
    },
    async changeOwnPassword({ userId, currentPassword, newPassword }) {
      const acct = accounts.get(userId);
      if (!acct) throw new Error('Missing');
      if (currentPassword !== acct.password) {
        throw new UnauthorizedError('Current password is incorrect');
      }
      acct.password = newPassword;
      acct.mustChangePassword = false;
    },
  };

  const toItem = (acct: {
    id: string;
    email: string;
    name: string;
    role: AdminSessionUser['role'];
    permissions: AdminPermission[];
    isActive: boolean;
    mustChangePassword: boolean;
    createdAt: string;
  }): AccessUserItem => ({
    id: acct.id,
    email: acct.email,
    name: acct.name,
    role: acct.role,
    permissions: resolveEffectivePermissions(acct.role, acct.permissions),
    isActive: acct.isActive,
    mustChangePassword: acct.mustChangePassword,
    lastLoginAt: null,
    createdAt: acct.createdAt,
    activeSessionCount: 0,
  });

  const adminAccessService: AdminAccessService = {
    getCatalog: () => ({
      permissions: PERMISSION_CATALOG,
      rolePresets: ROLE_PERMISSION_PRESETS,
    }),
    async listUsers() {
      return { users: Array.from(accounts.values()).map(toItem) };
    },
    async createUser(input) {
      const id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
      const initialPassword = input.password ?? 'Temp-Pass-1234-AbCd';
      const created = {
        id,
        email: input.email,
        name: input.name,
        role: input.role,
        permissions: resolveEffectivePermissions(input.role, input.permissions),
        mustChangePassword: true,
        password: initialPassword,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      accounts.set(id, created);
      return { user: toItem(created), initialPassword };
    },
    async updateUser(userId, patch) {
      const acct = accounts.get(userId);
      if (!acct) throw new BadRequestError('Not found');
      if (acct.role === 'founder' && patch.isActive === false) {
        const activeFounders = Array.from(accounts.values()).filter(
          (u) => u.role === 'founder' && u.isActive,
        ).length;
        if (activeFounders <= 1) {
          throw new BadRequestError('Cannot deactivate or demote the last active founder');
        }
      }
      if (patch.name !== undefined) acct.name = patch.name;
      if (patch.role !== undefined) acct.role = patch.role;
      if (patch.permissions !== undefined) {
        acct.permissions = resolveEffectivePermissions(acct.role, patch.permissions);
      }
      if (patch.isActive !== undefined) acct.isActive = patch.isActive;
      return { user: toItem(acct) };
    },
    async resetPassword(userId, password) {
      const acct = accounts.get(userId);
      if (!acct) throw new BadRequestError('Not found');
      const temporaryPassword = password ?? 'Reset-Pass-5678-Wxyz';
      acct.password = temporaryPassword;
      acct.mustChangePassword = true;
      return { ok: true, temporaryPassword };
    },
    async deleteUser(userId) {
      accounts.delete(userId);
    },
  };

  const adminContentService = {
    listSubjects: vi.fn(async () => ({ page: 1, limit: 25, total: 0, items: [] })),
    createSubject: vi.fn(async () => ({ subject: { slug: 'cs-801' } })),
    setSubjectStatus: vi.fn(async () => ({ subject: { status: 'published' } })),
  } as unknown as AdminContentService;

  const adminOpsService = {
    getOverview: vi.fn(async () => ({ kpis: {} })),
    listAuditLogs: vi.fn(async () => ({ items: [] })),
    triggerRevalidate: vi.fn(async () => ({ sent: true })),
  } as unknown as AdminOpsService;

  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    app = await buildApp({
      env: makeTestEnv(),
      skipExternalConnections: true,
      authService,
      adminAccessService,
      adminContentService,
      adminOpsService,
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces granular permissions and stealth 404 on restricted endpoints', async () => {
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${limitedToken}` };

    const listRes = await app.inject({ method: 'GET', url: '/v1/admin/subjects', headers });
    expect(listRes.statusCode).toBe(200);

    const createRes = await app.inject({
      method: 'POST',
      url: '/v1/admin/subjects',
      headers,
      payload: {
        slug: 'cs-801',
        code: 'CS-801',
        title: 'Soft Computing',
        canonicalBranchSlug: 'cse',
        canonicalSemester: 8,
      },
    });
    expect(createRes.statusCode).toBe(201);

    const publishRes = await app.inject({
      method: 'PATCH',
      url: '/v1/admin/subjects/cs-801/status',
      headers,
      payload: { status: 'published' },
    });
    expect(publishRes.statusCode).toBe(403);

    const accessRes = await app.inject({ method: 'GET', url: '/v1/admin/access/users', headers });
    expect(accessRes.statusCode).toBe(404);

    const auditRes = await app.inject({ method: 'GET', url: '/v1/admin/ops/audit-logs', headers });
    expect(auditRes.statusCode).toBe(404);

    const revRes = await app.inject({
      method: 'POST',
      url: '/v1/admin/ops/revalidate',
      headers,
      payload: { tags: ['catalog'] },
    });
    expect(revRes.statusCode).toBe(404);
  });

  it('returns ONLY granted permissions on GET /v1/auth/me', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { cookie: `${ADMIN_SESSION_COOKIE}=${limitedToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { user: AdminSessionUser };
    expect(body.user.permissions).toEqual(['subjects.read', 'subjects.write']);
    expect(body.user.permissions).not.toContain('access.manage');
    expect(body.user.permissions).not.toContain('ops.audit');
  });

  it('handles self-service password change and email update password verification', async () => {
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${limitedToken}` };

    const badPass = await app.inject({
      method: 'PATCH',
      url: '/v1/auth/account/password',
      headers,
      payload: { currentPassword: 'wrong-password', newPassword: 'new-strong-password-1' },
    });
    expect(badPass.statusCode).toBe(401);

    const goodPass = await app.inject({
      method: 'PATCH',
      url: '/v1/auth/account/password',
      headers,
      payload: { currentPassword: 'initial-password-123', newPassword: 'new-strong-password-1' },
    });
    expect(goodPass.statusCode).toBe(200);
    expect(accounts.get(limitedId)?.mustChangePassword).toBe(false);

    const badEmail = await app.inject({
      method: 'PATCH',
      url: '/v1/auth/account/profile',
      headers,
      payload: { email: 'new-writer@lastoption.in' },
    });
    expect(badEmail.statusCode).toBe(401);

    const goodEmail = await app.inject({
      method: 'PATCH',
      url: '/v1/auth/account/profile',
      headers,
      payload: {
        email: 'new-writer@lastoption.in',
        currentPassword: 'new-strong-password-1',
      },
    });
    expect(goodEmail.statusCode).toBe(200);
    expect((goodEmail.json() as { user: AdminSessionUser }).user.email).toBe(
      'new-writer@lastoption.in',
    );
  });

  it('allows founder to create, update, reset password, and blocks deactivating last founder', async () => {
    const headers = { cookie: `${ADMIN_SESSION_COOKIE}=${founderToken}` };

    const created = await app.inject({
      method: 'POST',
      url: '/v1/admin/access/users',
      headers,
      payload: {
        name: 'Dev One',
        email: 'dev1@lastoption.in',
        role: 'developer',
        permissions: ['overview.view', 'subjects.read'],
      },
    });
    expect(created.statusCode).toBe(201);
    const createdBody = created.json() as { user: AccessUserItem; initialPassword: string };
    expect(createdBody.initialPassword.length).toBeGreaterThanOrEqual(10);

    const updated = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/access/users/${createdBody.user.id}`,
      headers,
      payload: { permissions: ['overview.view', 'subjects.read', 'import.run'] },
    });
    expect(updated.statusCode).toBe(200);
    expect((updated.json() as { user: AccessUserItem }).user.permissions).toContain('import.run');

    const reset = await app.inject({
      method: 'POST',
      url: `/v1/admin/access/users/${createdBody.user.id}/reset-password`,
      headers,
      payload: {},
    });
    expect(reset.statusCode).toBe(200);
    expect(
      (reset.json() as { temporaryPassword: string }).temporaryPassword.length,
    ).toBeGreaterThan(8);

    const deactivateFounder = await app.inject({
      method: 'PATCH',
      url: `/v1/admin/access/users/${founderId}`,
      headers,
      payload: { isActive: false },
    });
    expect(deactivateFounder.statusCode).toBe(400);
  });
});
