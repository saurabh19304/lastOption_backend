import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '@/app';
import { loadEnv } from '@/config/env';
import { generateOpaqueToken, hashPassword, sha256Hex, verifyPassword } from '@/lib/crypto';
import { UnauthorizedError } from '@/lib/errors';
import { ADMIN_SESSION_COOKIE, SESSION_TTL_SECONDS } from '@/modules/auth/auth.constants';
import { requireAdmin, requireRole } from '@/modules/auth/auth.guard';
import type { AdminRole } from '@/modules/auth/auth.schema';
import type { AuthService } from '@/modules/auth/auth.service';
import { ALL_ADMIN_PERMISSIONS, ROLE_PERMISSION_PRESETS } from '@/modules/auth/permissions';

interface FakeUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  isActive: boolean;
  passwordHash: string;
}

interface FakeSession {
  id: string;
  userId: string;
  tokenHash: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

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

function createInMemoryAuthFixture(users: FakeUser[]) {
  const sessions: FakeSession[] = [];

  const service: AuthService = {
    async loginAdmin({ email, password, ipAddress, userAgent }) {
      const normalized = email.trim().toLowerCase();
      const user = users.find((u) => u.email === normalized);
      if (!user?.isActive || !(await verifyPassword(user.passwordHash, password))) {
        throw new UnauthorizedError('Invalid email or password');
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);
      const rawToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(rawToken);
      sessions.push({
        id: randomUUID(),
        userId: user.id,
        tokenHash,
        ipAddress,
        userAgent,
        createdAt: now,
        expiresAt,
        revokedAt: null,
      });

      return {
        rawToken,
        expiresAt,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          permissions:
            user.role === 'founder'
              ? [...ALL_ADMIN_PERMISSIONS]
              : [...ROLE_PERMISSION_PRESETS[user.role]],
          mustChangePassword: false,
        },
      };
    },

    async resolveAdminSession(rawToken) {
      const tokenHash = sha256Hex(rawToken);
      const now = Date.now();
      const session = sessions.find(
        (s) => s.tokenHash === tokenHash && s.revokedAt === null && s.expiresAt.getTime() > now,
      );
      if (!session) {
        return null;
      }
      const user = users.find((u) => u.id === session.userId && u.isActive);
      if (!user) {
        return null;
      }
      return {
        sessionId: session.id,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          permissions:
            user.role === 'founder'
              ? [...ALL_ADMIN_PERMISSIONS]
              : [...ROLE_PERMISSION_PRESETS[user.role]],
          mustChangePassword: false,
        },
      };
    },

    async logoutSession({ rawToken }) {
      if (!rawToken) {
        return;
      }
      const tokenHash = sha256Hex(rawToken);
      const session = sessions.find((s) => s.tokenHash === tokenHash && s.revokedAt === null);
      if (session) {
        session.revokedAt = new Date();
      }
    },

    async logoutAllSessions({ userId }) {
      const now = new Date();
      for (const s of sessions) {
        if (s.userId === userId && s.revokedAt === null) {
          s.revokedAt = now;
        }
      }
    },

    async listActiveSessions({ userId, currentSessionId }) {
      const now = Date.now();
      return sessions
        .filter((s) => s.userId === userId && s.revokedAt === null && s.expiresAt.getTime() > now)
        .map((s) => ({
          id: s.id,
          ipAddress: s.ipAddress,
          userAgent: s.userAgent,
          createdAt: s.createdAt.toISOString(),
          expiresAt: s.expiresAt.toISOString(),
          isCurrent: s.id === currentSessionId,
        }));
    },

    async revokeSessionById({ userId, sessionId }) {
      const session = sessions.find(
        (s) => s.id === sessionId && s.userId === userId && s.revokedAt === null,
      );
      if (!session) {
        throw new UnauthorizedError('Session not found');
      }
      session.revokedAt = new Date();
    },

    async updateOwnProfile() {
      throw new Error('Not used in auth.test.ts');
    },

    async changeOwnPassword() {
      throw new Error('Not used in auth.test.ts');
    },
  };

  return { service, sessions };
}

function extractSessionCookie(setCookieHeader: string | string[] | undefined): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const match = list.find((entry) => entry.startsWith(`${ADMIN_SESSION_COOKIE}=`));
  if (!match) {
    throw new Error('Expected session cookie to be set');
  }
  return match.split(';')[0] ?? '';
}

function extractRawToken(cookiePair: string): string {
  return cookiePair.slice(`${ADMIN_SESSION_COOKIE}=`.length);
}

describe('Phase 3 admin auth, sessions & RBAC', () => {
  let founderPasswordHash = '';
  let editorPasswordHash = '';

  beforeAll(async () => {
    founderPasswordHash = await hashPassword('CorrectHorseBattery1!');
    editorPasswordHash = await hashPassword('EditorSecretPass2!');
  });

  function makeUsers(): FakeUser[] {
    return [
      {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'founder@lastoption.in',
        name: 'Founder',
        role: 'founder',
        isActive: true,
        passwordHash: founderPasswordHash,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        email: 'editor@lastoption.in',
        name: 'Editor',
        role: 'editor',
        isActive: true,
        passwordHash: editorPasswordHash,
      },
    ];
  }

  it('logs in with valid credentials, strips passwordHash, sets HttpOnly SameSite=Lax cookie, and stores only SHA-256 tokenHash', async () => {
    const fixture = createInMemoryAuthFixture(makeUsers());
    const app = await buildApp({
      env: makeTestEnv(),
      authService: fixture.service,
      skipExternalConnections: true,
    });
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'founder@lastoption.in', password: 'CorrectHorseBattery1!' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json<{ user: Record<string, unknown> }>();
      expect(body.user.email).toBe('founder@lastoption.in');
      expect(body.user.role).toBe('founder');
      expect('passwordHash' in body.user).toBe(false);

      const setCookie = res.headers['set-cookie'];
      const rawSetCookie = Array.isArray(setCookie)
        ? setCookie.join('; ')
        : String(setCookie ?? '');
      expect(rawSetCookie).toContain(`${ADMIN_SESSION_COOKIE}=`);
      expect(rawSetCookie).toContain('HttpOnly');
      expect(rawSetCookie).toContain('SameSite=Lax');

      const cookiePair = extractSessionCookie(setCookie);
      const rawToken = extractRawToken(cookiePair);
      expect(fixture.sessions).toHaveLength(1);
      expect(fixture.sessions[0]?.tokenHash).toBe(sha256Hex(rawToken));
      expect(fixture.sessions[0]?.tokenHash).not.toBe(rawToken);
    } finally {
      await app.close();
    }
  });

  it('returns 401 UNAUTHORIZED for wrong password or unknown email', async () => {
    const fixture = createInMemoryAuthFixture(makeUsers());
    const app = await buildApp({
      env: makeTestEnv(),
      authService: fixture.service,
      skipExternalConnections: true,
    });
    try {
      const wrongPass = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'founder@lastoption.in', password: 'WrongPassword!' },
      });
      expect(wrongPass.statusCode).toBe(401);
      expect(wrongPass.json<{ error: { code: string } }>().error.code).toBe('UNAUTHORIZED');

      const unknown = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'nobody@lastoption.in', password: 'WrongPassword!' },
      });
      expect(unknown.statusCode).toBe(401);
      expect(unknown.json<{ error: { code: string } }>().error.code).toBe('UNAUTHORIZED');
    } finally {
      await app.close();
    }
  });

  it('protects GET /v1/auth/me and returns user for valid cookie', async () => {
    const fixture = createInMemoryAuthFixture(makeUsers());
    const app = await buildApp({
      env: makeTestEnv(),
      authService: fixture.service,
      skipExternalConnections: true,
    });
    try {
      const missing = await app.inject({ method: 'GET', url: '/v1/auth/me' });
      expect(missing.statusCode).toBe(401);

      const invalid = await app.inject({
        method: 'GET',
        url: '/v1/auth/me',
        headers: { cookie: `${ADMIN_SESSION_COOKIE}=invalid-token` },
      });
      expect(invalid.statusCode).toBe(401);

      const login = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'founder@lastoption.in', password: 'CorrectHorseBattery1!' },
      });
      const cookie = extractSessionCookie(login.headers['set-cookie']);

      const me = await app.inject({
        method: 'GET',
        url: '/v1/auth/me',
        headers: { cookie },
      });
      expect(me.statusCode).toBe(200);
      expect(me.json<{ user: { email: string } }>().user.email).toBe('founder@lastoption.in');
    } finally {
      await app.close();
    }
  });

  it('revokes session on POST /v1/auth/logout and rejects subsequent /me', async () => {
    const fixture = createInMemoryAuthFixture(makeUsers());
    const app = await buildApp({
      env: makeTestEnv(),
      authService: fixture.service,
      skipExternalConnections: true,
    });
    try {
      const login = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'founder@lastoption.in', password: 'CorrectHorseBattery1!' },
      });
      const cookie = extractSessionCookie(login.headers['set-cookie']);

      const logout = await app.inject({
        method: 'POST',
        url: '/v1/auth/logout',
        headers: { cookie },
      });
      expect(logout.statusCode).toBe(200);
      expect(logout.json<{ ok: boolean }>().ok).toBe(true);

      const afterLogout = await app.inject({
        method: 'GET',
        url: '/v1/auth/me',
        headers: { cookie },
      });
      expect(afterLogout.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it('revokes all active sessions on POST /v1/auth/logout-all', async () => {
    const fixture = createInMemoryAuthFixture(makeUsers());
    const app = await buildApp({
      env: makeTestEnv(),
      authService: fixture.service,
      skipExternalConnections: true,
    });
    try {
      const login1 = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'founder@lastoption.in', password: 'CorrectHorseBattery1!' },
      });
      const login2 = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'founder@lastoption.in', password: 'CorrectHorseBattery1!' },
      });
      const cookie1 = extractSessionCookie(login1.headers['set-cookie']);
      const cookie2 = extractSessionCookie(login2.headers['set-cookie']);

      const logoutAll = await app.inject({
        method: 'POST',
        url: '/v1/auth/logout-all',
        headers: { cookie: cookie1 },
      });
      expect(logoutAll.statusCode).toBe(200);

      expect(
        (await app.inject({ method: 'GET', url: '/v1/auth/me', headers: { cookie: cookie1 } }))
          .statusCode,
      ).toBe(401);
      expect(
        (await app.inject({ method: 'GET', url: '/v1/auth/me', headers: { cookie: cookie2 } }))
          .statusCode,
      ).toBe(401);
    } finally {
      await app.close();
    }
  });

  it('enforces requireRole("founder") allowing founder and rejecting editor with 403', async () => {
    const fixture = createInMemoryAuthFixture(makeUsers());
    const app = await buildApp({
      env: makeTestEnv(),
      authService: fixture.service,
      skipExternalConnections: true,
    });
    app.get(
      '/__test/founder-only',
      { preHandler: [requireAdmin, requireRole('founder')] },
      async () => {
        return { allowed: true };
      },
    );

    try {
      const founderLogin = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'founder@lastoption.in', password: 'CorrectHorseBattery1!' },
      });
      const editorLogin = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'editor@lastoption.in', password: 'EditorSecretPass2!' },
      });

      const founderRes = await app.inject({
        method: 'GET',
        url: '/__test/founder-only',
        headers: { cookie: extractSessionCookie(founderLogin.headers['set-cookie']) },
      });
      expect(founderRes.statusCode).toBe(200);

      const editorRes = await app.inject({
        method: 'GET',
        url: '/__test/founder-only',
        headers: { cookie: extractSessionCookie(editorLogin.headers['set-cookie']) },
      });
      expect(editorRes.statusCode).toBe(403);
      expect(editorRes.json<{ error: { code: string } }>().error.code).toBe('FORBIDDEN');
    } finally {
      await app.close();
    }
  });

  it('enforces 5 req / 15 min rate limit on POST /v1/auth/login', async () => {
    const fixture = createInMemoryAuthFixture(makeUsers());
    const app = await buildApp({
      env: makeTestEnv(),
      authService: fixture.service,
      skipExternalConnections: true,
    });
    try {
      for (let i = 0; i < 5; i += 1) {
        const res = await app.inject({
          method: 'POST',
          url: '/v1/auth/login',
          payload: { email: 'founder@lastoption.in', password: 'WrongPassword!' },
        });
        expect(res.statusCode).toBe(401);
      }
      const sixth = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'founder@lastoption.in', password: 'WrongPassword!' },
      });
      expect(sixth.statusCode).toBe(429);
      expect(sixth.json<{ error: { code: string } }>().error.code).toBe('RATE_LIMITED');
    } finally {
      await app.close();
    }
  });
});
