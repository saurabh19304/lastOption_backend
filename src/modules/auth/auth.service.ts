import { and, desc, eq, gt, isNull, ne } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type Redis from 'ioredis';
import type * as schema from '@/db/schema';
import { adminSessions, adminUsers } from '@/db/schema';
import { recordAuditLog } from '@/lib/audit';
import { generateOpaqueToken, hashPassword, sha256Hex, verifyPassword } from '@/lib/crypto';
import { ConflictError, NotFoundError, UnauthorizedError } from '@/lib/errors';
import {
  MAX_USER_AGENT_LENGTH,
  SESSION_CACHE_TTL_SECONDS,
  SESSION_TTL_SECONDS,
  sessionCacheKey,
} from './auth.constants';
import type { AdminSessionUser, SessionItemResponse } from './auth.schema';
import { resolveEffectivePermissions } from './permissions';

export interface AuthServiceDeps {
  orm: PostgresJsDatabase<typeof schema>;
  redis: Pick<Redis, 'get' | 'set' | 'del'> | null;
}

interface CachedSession {
  sessionId: string;
  user: AdminSessionUser;
  expiresAt: string;
}

export interface LoginAdminInput {
  email: string;
  password: string;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface LoginAdminResult {
  rawToken: string;
  expiresAt: Date;
  user: AdminSessionUser;
}

export interface ResolvedAdminSession {
  sessionId: string;
  user: AdminSessionUser;
}

export interface UpdateOwnProfileInput {
  userId: string;
  name?: string;
  email?: string;
  currentPassword?: string;
  ipAddress: string | null;
}

export interface ChangeOwnPasswordInput {
  userId: string;
  currentSessionId: string;
  currentPassword: string;
  newPassword: string;
  revokeOtherSessions?: boolean;
  ipAddress: string | null;
}

export interface AuthService {
  loginAdmin: (input: LoginAdminInput) => Promise<LoginAdminResult>;
  resolveAdminSession: (rawToken: string) => Promise<ResolvedAdminSession | null>;
  logoutSession: (input: {
    rawToken: string | undefined;
    ipAddress: string | null;
  }) => Promise<void>;
  logoutAllSessions: (input: { userId: string; ipAddress: string | null }) => Promise<void>;
  listActiveSessions: (input: {
    userId: string;
    currentSessionId: string;
  }) => Promise<SessionItemResponse[]>;
  revokeSessionById: (input: {
    userId: string;
    sessionId: string;
    ipAddress: string | null;
  }) => Promise<void>;
  updateOwnProfile: (input: UpdateOwnProfileInput) => Promise<AdminSessionUser>;
  changeOwnPassword: (input: ChangeOwnPasswordInput) => Promise<void>;
}

let dummyHashPromise: Promise<string> | null = null;
function getDummyPasswordHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword('lastoption-dummy-timing-guard-password');
  }
  return dummyHashPromise;
}

function truncateUserAgent(userAgent: string | null): string | null {
  if (!userAgent) {
    return null;
  }
  return userAgent.length > MAX_USER_AGENT_LENGTH
    ? userAgent.slice(0, MAX_USER_AGENT_LENGTH)
    : userAgent;
}

async function cacheSession(
  redis: AuthServiceDeps['redis'],
  tokenHash: string,
  sessionId: string,
  user: AdminSessionUser,
  expiresAt: Date,
): Promise<void> {
  if (!redis) {
    return;
  }
  const payload: CachedSession = {
    sessionId,
    user,
    expiresAt: expiresAt.toISOString(),
  };
  try {
    await redis.set(
      sessionCacheKey(tokenHash),
      JSON.stringify(payload),
      'EX',
      SESSION_CACHE_TTL_SECONDS,
    );
  } catch {
    // Best-effort cache write; Postgres remains the source of truth.
  }
}

export async function deleteCachedSessions(
  redis: AuthServiceDeps['redis'],
  tokenHashes: string[],
): Promise<void> {
  if (!redis || tokenHashes.length === 0) {
    return;
  }
  try {
    const keys = tokenHashes.map((hash) => sessionCacheKey(hash));
    await redis.del(...keys);
  } catch {
    // Best-effort cache invalidation.
  }
}

export async function invalidateUserSessionCaches(
  deps: Pick<AuthServiceDeps, 'orm' | 'redis'>,
  userId: string,
): Promise<void> {
  if (!deps.redis) {
    return;
  }
  const activeRows = await deps.orm
    .select({ tokenHash: adminSessions.tokenHash })
    .from(adminSessions)
    .where(and(eq(adminSessions.userId, userId), isNull(adminSessions.revokedAt)));
  await deleteCachedSessions(
    deps.redis,
    activeRows.map((row) => row.tokenHash),
  );
}

export function createAuthService(deps: AuthServiceDeps): AuthService {
  const { orm, redis } = deps;

  return {
    async loginAdmin({ email, password, ipAddress, userAgent }) {
      const normalizedEmail = email.trim().toLowerCase();
      const [user] = await orm
        .select({
          id: adminUsers.id,
          email: adminUsers.email,
          name: adminUsers.name,
          role: adminUsers.role,
          permissions: adminUsers.permissions,
          mustChangePassword: adminUsers.mustChangePassword,
          isActive: adminUsers.isActive,
          passwordHash: adminUsers.passwordHash,
        })
        .from(adminUsers)
        .where(eq(adminUsers.email, normalizedEmail))
        .limit(1);

      if (!user) {
        await verifyPassword(await getDummyPasswordHash(), password);
        throw new UnauthorizedError('Invalid email or password');
      }

      const passwordValid = await verifyPassword(user.passwordHash, password);
      if (!user.isActive || !passwordValid) {
        throw new UnauthorizedError('Invalid email or password');
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);
      const rawToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(rawToken);
      const safeUserAgent = truncateUserAgent(userAgent);

      const [createdSession] = await orm
        .insert(adminSessions)
        .values({
          userId: user.id,
          tokenHash,
          ipAddress,
          userAgent: safeUserAgent,
          expiresAt,
        })
        .returning({ id: adminSessions.id });

      if (!createdSession) {
        throw new Error('Failed to create admin session');
      }

      await orm
        .update(adminUsers)
        .set({ lastLoginAt: now, updatedAt: now })
        .where(eq(adminUsers.id, user.id));

      await recordAuditLog(orm, {
        actorId: user.id,
        action: 'auth.login',
        entityType: 'admin_session',
        entityId: createdSession.id,
        diffSummary: { email: user.email },
        ipAddress,
      });

      const sessionUser: AdminSessionUser = {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        permissions: resolveEffectivePermissions(user.role, user.permissions),
        mustChangePassword: user.mustChangePassword,
      };

      await cacheSession(redis, tokenHash, createdSession.id, sessionUser, expiresAt);

      return { rawToken, expiresAt, user: sessionUser };
    },

    async resolveAdminSession(rawToken) {
      if (!rawToken) {
        return null;
      }
      const tokenHash = sha256Hex(rawToken);
      const now = new Date();

      if (redis) {
        try {
          const cached = await redis.get(sessionCacheKey(tokenHash));
          if (cached) {
            const parsed = JSON.parse(cached) as CachedSession;
            if (Date.parse(parsed.expiresAt) > now.getTime()) {
              const user: AdminSessionUser = {
                ...parsed.user,
                permissions: resolveEffectivePermissions(parsed.user.role, parsed.user.permissions),
                mustChangePassword: Boolean(parsed.user.mustChangePassword),
              };
              return { sessionId: parsed.sessionId, user };
            }
          }
        } catch {
          // Ignore Redis errors and fall back to Postgres.
        }
      }

      const [row] = await orm
        .select({
          sessionId: adminSessions.id,
          expiresAt: adminSessions.expiresAt,
          userId: adminUsers.id,
          email: adminUsers.email,
          name: adminUsers.name,
          role: adminUsers.role,
          permissions: adminUsers.permissions,
          mustChangePassword: adminUsers.mustChangePassword,
        })
        .from(adminSessions)
        .innerJoin(adminUsers, eq(adminSessions.userId, adminUsers.id))
        .where(
          and(
            eq(adminSessions.tokenHash, tokenHash),
            isNull(adminSessions.revokedAt),
            gt(adminSessions.expiresAt, now),
            eq(adminUsers.isActive, true),
          ),
        )
        .limit(1);

      if (!row) {
        return null;
      }

      const sessionUser: AdminSessionUser = {
        id: row.userId,
        email: row.email,
        name: row.name,
        role: row.role,
        permissions: resolveEffectivePermissions(row.role, row.permissions),
        mustChangePassword: row.mustChangePassword,
      };

      await cacheSession(redis, tokenHash, row.sessionId, sessionUser, row.expiresAt);

      return { sessionId: row.sessionId, user: sessionUser };
    },

    async logoutSession({ rawToken, ipAddress }) {
      if (!rawToken) {
        return;
      }
      const tokenHash = sha256Hex(rawToken);
      const now = new Date();

      const [revoked] = await orm
        .update(adminSessions)
        .set({ revokedAt: now })
        .where(and(eq(adminSessions.tokenHash, tokenHash), isNull(adminSessions.revokedAt)))
        .returning({ id: adminSessions.id, userId: adminSessions.userId });

      await deleteCachedSessions(redis, [tokenHash]);

      if (revoked) {
        await recordAuditLog(orm, {
          actorId: revoked.userId,
          action: 'auth.logout',
          entityType: 'admin_session',
          entityId: revoked.id,
          ipAddress,
        });
      }
    },

    async logoutAllSessions({ userId, ipAddress }) {
      const now = new Date();
      const activeRows = await orm
        .select({ id: adminSessions.id, tokenHash: adminSessions.tokenHash })
        .from(adminSessions)
        .where(and(eq(adminSessions.userId, userId), isNull(adminSessions.revokedAt)));

      if (activeRows.length > 0) {
        await orm
          .update(adminSessions)
          .set({ revokedAt: now })
          .where(and(eq(adminSessions.userId, userId), isNull(adminSessions.revokedAt)));

        await deleteCachedSessions(
          redis,
          activeRows.map((row) => row.tokenHash),
        );
      }

      await recordAuditLog(orm, {
        actorId: userId,
        action: 'auth.logout_all',
        entityType: 'admin_user',
        entityId: userId,
        diffSummary: { revokedCount: activeRows.length },
        ipAddress,
      });
    },

    async listActiveSessions({ userId, currentSessionId }) {
      const now = new Date();
      const rows = await orm
        .select({
          id: adminSessions.id,
          ipAddress: adminSessions.ipAddress,
          userAgent: adminSessions.userAgent,
          createdAt: adminSessions.createdAt,
          expiresAt: adminSessions.expiresAt,
        })
        .from(adminSessions)
        .where(
          and(
            eq(adminSessions.userId, userId),
            isNull(adminSessions.revokedAt),
            gt(adminSessions.expiresAt, now),
          ),
        )
        .orderBy(desc(adminSessions.createdAt));

      return rows.map((row) => ({
        id: row.id,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        isCurrent: row.id === currentSessionId,
      }));
    },

    async revokeSessionById({ userId, sessionId, ipAddress }) {
      const now = new Date();
      const [revoked] = await orm
        .update(adminSessions)
        .set({ revokedAt: now })
        .where(
          and(
            eq(adminSessions.id, sessionId),
            eq(adminSessions.userId, userId),
            isNull(adminSessions.revokedAt),
          ),
        )
        .returning({ id: adminSessions.id, tokenHash: adminSessions.tokenHash });

      if (!revoked) {
        throw new NotFoundError('Session not found');
      }

      await deleteCachedSessions(redis, [revoked.tokenHash]);

      await recordAuditLog(orm, {
        actorId: userId,
        action: 'auth.session_revoked',
        entityType: 'admin_session',
        entityId: revoked.id,
        ipAddress,
      });
    },

    async updateOwnProfile({ userId, name, email, currentPassword, ipAddress }) {
      const [existing] = await orm
        .select({
          id: adminUsers.id,
          email: adminUsers.email,
          name: adminUsers.name,
          role: adminUsers.role,
          permissions: adminUsers.permissions,
          mustChangePassword: adminUsers.mustChangePassword,
          passwordHash: adminUsers.passwordHash,
        })
        .from(adminUsers)
        .where(eq(adminUsers.id, userId))
        .limit(1);

      if (!existing) {
        throw new NotFoundError('Account not found');
      }

      const normalizedEmail = email?.trim().toLowerCase();
      const emailChanged = Boolean(normalizedEmail && normalizedEmail !== existing.email);

      if (emailChanged && normalizedEmail) {
        if (!currentPassword) {
          throw new UnauthorizedError('Current password is required to change login email');
        }
        const ok = await verifyPassword(existing.passwordHash, currentPassword);
        if (!ok) {
          throw new UnauthorizedError('Current password is required to change login email');
        }
        const [dupe] = await orm
          .select({ id: adminUsers.id })
          .from(adminUsers)
          .where(and(eq(adminUsers.email, normalizedEmail), ne(adminUsers.id, userId)))
          .limit(1);
        if (dupe) {
          throw new ConflictError('Email is already in use');
        }
      }

      const [updated] = await orm
        .update(adminUsers)
        .set({
          ...(name !== undefined ? { name: name.trim() } : {}),
          ...(emailChanged && normalizedEmail ? { email: normalizedEmail } : {}),
          updatedAt: new Date(),
        })
        .where(eq(adminUsers.id, userId))
        .returning({
          id: adminUsers.id,
          email: adminUsers.email,
          name: adminUsers.name,
          role: adminUsers.role,
          permissions: adminUsers.permissions,
          mustChangePassword: adminUsers.mustChangePassword,
        });

      if (!updated) {
        throw new NotFoundError('Account not found');
      }

      await invalidateUserSessionCaches({ orm, redis }, userId);

      await recordAuditLog(orm, {
        actorId: userId,
        action: 'auth.profile_updated',
        entityType: 'admin_user',
        entityId: userId,
        diffSummary: {
          nameChanged: name !== undefined && name.trim() !== existing.name,
          emailChanged,
        },
        ipAddress,
      });

      return {
        id: updated.id,
        email: updated.email,
        name: updated.name,
        role: updated.role,
        permissions: resolveEffectivePermissions(updated.role, updated.permissions),
        mustChangePassword: updated.mustChangePassword,
      };
    },

    async changeOwnPassword({
      userId,
      currentSessionId,
      currentPassword,
      newPassword,
      revokeOtherSessions,
      ipAddress,
    }) {
      const [existing] = await orm
        .select({
          id: adminUsers.id,
          passwordHash: adminUsers.passwordHash,
        })
        .from(adminUsers)
        .where(eq(adminUsers.id, userId))
        .limit(1);

      if (!existing) {
        throw new NotFoundError('Account not found');
      }

      const valid = await verifyPassword(existing.passwordHash, currentPassword);
      if (!valid) {
        throw new UnauthorizedError('Current password is incorrect');
      }

      const nextHash = await hashPassword(newPassword);
      const now = new Date();

      await orm
        .update(adminUsers)
        .set({ passwordHash: nextHash, mustChangePassword: false, updatedAt: now })
        .where(eq(adminUsers.id, userId));

      let revokedOthers = 0;
      if (revokeOtherSessions) {
        const otherRows = await orm
          .select({ id: adminSessions.id, tokenHash: adminSessions.tokenHash })
          .from(adminSessions)
          .where(
            and(
              eq(adminSessions.userId, userId),
              ne(adminSessions.id, currentSessionId),
              isNull(adminSessions.revokedAt),
            ),
          );
        if (otherRows.length > 0) {
          await orm
            .update(adminSessions)
            .set({ revokedAt: now })
            .where(
              and(
                eq(adminSessions.userId, userId),
                ne(adminSessions.id, currentSessionId),
                isNull(adminSessions.revokedAt),
              ),
            );
          await deleteCachedSessions(
            redis,
            otherRows.map((row) => row.tokenHash),
          );
          revokedOthers = otherRows.length;
        }
      }

      await invalidateUserSessionCaches({ orm, redis }, userId);

      await recordAuditLog(orm, {
        actorId: userId,
        action: 'auth.password_changed',
        entityType: 'admin_user',
        entityId: userId,
        diffSummary: { revokedOtherSessions: revokedOthers },
        ipAddress,
      });
    },
  };
}
