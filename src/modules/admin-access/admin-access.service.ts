import { randomBytes } from 'node:crypto';
import { and, asc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type Redis from 'ioredis';
import type * as schema from '@/db/schema';
import { adminSessions, adminUsers } from '@/db/schema';
import { recordAuditLog } from '@/lib/audit';
import { hashPassword } from '@/lib/crypto';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/lib/errors';
import type { AdminRole } from '@/modules/auth/auth.schema';
import { deleteCachedSessions, invalidateUserSessionCaches } from '@/modules/auth/auth.service';
import {
  type AdminPermission,
  PERMISSION_CATALOG,
  ROLE_PERMISSION_PRESETS,
  resolveEffectivePermissions,
} from '@/modules/auth/permissions';
import type { CreateAccessUserBody, UpdateAccessUserBody } from './admin-access.schema';

export interface AccessMutationContext {
  actorId: string;
  actorRole: AdminRole;
  ipAddress: string | null;
}

export interface AccessUserItem {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  permissions: AdminPermission[];
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  activeSessionCount: number;
}

export interface AdminAccessServiceDeps {
  orm: PostgresJsDatabase<typeof schema>;
  redis: Pick<Redis, 'get' | 'set' | 'del'> | null;
}

const TEMP_PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function generateTempPassword(length = 16): string {
  const bytes = randomBytes(length);
  let raw = '';
  for (let i = 0; i < length; i += 1) {
    const idx = (bytes[i] ?? 0) % TEMP_PASSWORD_ALPHABET.length;
    raw += TEMP_PASSWORD_ALPHABET[idx] ?? 'A';
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
}

function serializeUser(
  row: {
    id: string;
    email: string;
    name: string;
    role: AdminRole;
    permissions: AdminPermission[];
    isActive: boolean;
    mustChangePassword: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
  },
  activeSessionCount: number,
): AccessUserItem {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    permissions: resolveEffectivePermissions(row.role, row.permissions),
    isActive: row.isActive,
    mustChangePassword: row.mustChangePassword,
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    activeSessionCount,
  };
}

export interface AdminAccessService {
  getCatalog: () => {
    permissions: typeof PERMISSION_CATALOG;
    rolePresets: typeof ROLE_PERMISSION_PRESETS;
  };
  listUsers: () => Promise<{ users: AccessUserItem[] }>;
  createUser: (
    input: CreateAccessUserBody,
    ctx: AccessMutationContext,
  ) => Promise<{ user: AccessUserItem; initialPassword: string }>;
  updateUser: (
    userId: string,
    patch: UpdateAccessUserBody,
    ctx: AccessMutationContext,
  ) => Promise<{ user: AccessUserItem }>;
  resetPassword: (
    userId: string,
    password: string | undefined,
    ctx: AccessMutationContext,
  ) => Promise<{ ok: true; temporaryPassword: string }>;
  deleteUser: (userId: string, ctx: AccessMutationContext) => Promise<void>;
}

export function createAdminAccessService(deps: AdminAccessServiceDeps): AdminAccessService {
  const { orm, redis } = deps;

  async function countActiveFounders(): Promise<number> {
    const [row] = await orm
      .select({ count: sql<number>`count(*)::int` })
      .from(adminUsers)
      .where(and(eq(adminUsers.role, 'founder'), eq(adminUsers.isActive, true)));
    return row?.count ?? 0;
  }

  async function revokeAllSessionsForUser(userId: string): Promise<void> {
    const now = new Date();
    const activeRows = await orm
      .select({ tokenHash: adminSessions.tokenHash })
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
  }

  return {
    getCatalog() {
      return {
        permissions: PERMISSION_CATALOG,
        rolePresets: ROLE_PERMISSION_PRESETS,
      };
    },

    async listUsers() {
      const now = new Date();
      const [rows, sessionCounts] = await Promise.all([
        orm
          .select({
            id: adminUsers.id,
            email: adminUsers.email,
            name: adminUsers.name,
            role: adminUsers.role,
            permissions: adminUsers.permissions,
            isActive: adminUsers.isActive,
            mustChangePassword: adminUsers.mustChangePassword,
            lastLoginAt: adminUsers.lastLoginAt,
            createdAt: adminUsers.createdAt,
          })
          .from(adminUsers)
          .orderBy(asc(adminUsers.createdAt)),
        orm
          .select({
            userId: adminSessions.userId,
            count: sql<number>`count(*)::int`,
          })
          .from(adminSessions)
          .where(and(isNull(adminSessions.revokedAt), gt(adminSessions.expiresAt, now)))
          .groupBy(adminSessions.userId),
      ]);

      const countMap = new Map<string, number>();
      for (const entry of sessionCounts) {
        countMap.set(entry.userId, entry.count);
      }

      return {
        users: rows.map((row) => serializeUser(row, countMap.get(row.id) ?? 0)),
      };
    },

    async createUser(input, ctx) {
      if (
        ctx.actorRole !== 'founder' &&
        (input.role === 'founder' || input.permissions.includes('access.manage'))
      ) {
        throw new ForbiddenError('Only founders can assign founder role or access.manage');
      }

      const normalizedEmail = input.email.trim().toLowerCase();
      const [existing] = await orm
        .select({ id: adminUsers.id })
        .from(adminUsers)
        .where(eq(adminUsers.email, normalizedEmail))
        .limit(1);
      if (existing) {
        throw new ConflictError('Email is already in use');
      }

      const initialPassword = input.password ?? generateTempPassword();
      const passwordHash = await hashPassword(initialPassword);
      const effectivePermissions = resolveEffectivePermissions(input.role, input.permissions);

      const [created] = await orm
        .insert(adminUsers)
        .values({
          name: input.name.trim(),
          email: normalizedEmail,
          passwordHash,
          role: input.role,
          permissions: effectivePermissions,
          mustChangePassword: true,
          createdBy: ctx.actorId,
          isActive: true,
        })
        .returning({
          id: adminUsers.id,
          email: adminUsers.email,
          name: adminUsers.name,
          role: adminUsers.role,
          permissions: adminUsers.permissions,
          isActive: adminUsers.isActive,
          mustChangePassword: adminUsers.mustChangePassword,
          lastLoginAt: adminUsers.lastLoginAt,
          createdAt: adminUsers.createdAt,
        });

      if (!created) {
        throw new Error('Failed to create admin user');
      }

      await recordAuditLog(orm, {
        actorId: ctx.actorId,
        action: 'access.user_created',
        entityType: 'admin_user',
        entityId: created.id,
        diffSummary: { email: created.email, role: created.role },
        ipAddress: ctx.ipAddress,
      });

      return { user: serializeUser(created, 0), initialPassword };
    },

    async updateUser(userId, patch, ctx) {
      const [existing] = await orm
        .select({
          id: adminUsers.id,
          email: adminUsers.email,
          name: adminUsers.name,
          role: adminUsers.role,
          permissions: adminUsers.permissions,
          isActive: adminUsers.isActive,
        })
        .from(adminUsers)
        .where(eq(adminUsers.id, userId))
        .limit(1);

      if (!existing) {
        throw new NotFoundError('User not found');
      }

      const nextRole = patch.role ?? existing.role;
      const nextIsActive = patch.isActive ?? existing.isActive;
      const nextPermissions =
        patch.permissions !== undefined
          ? resolveEffectivePermissions(nextRole, patch.permissions)
          : resolveEffectivePermissions(nextRole, existing.permissions);

      if (
        ctx.actorRole !== 'founder' &&
        (nextRole === 'founder' || nextPermissions.includes('access.manage'))
      ) {
        throw new ForbiddenError('Only founders can assign founder role or access.manage');
      }

      if (existing.role === 'founder' && existing.isActive) {
        if (nextRole !== 'founder' || !nextIsActive) {
          const activeFounders = await countActiveFounders();
          if (activeFounders <= 1) {
            throw new BadRequestError('Cannot deactivate or demote the last active founder');
          }
        }
      }

      const normalizedEmail = patch.email?.trim().toLowerCase();
      if (normalizedEmail && normalizedEmail !== existing.email) {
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
          ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
          ...(normalizedEmail ? { email: normalizedEmail } : {}),
          role: nextRole,
          permissions: nextPermissions,
          isActive: nextIsActive,
          updatedAt: new Date(),
        })
        .where(eq(adminUsers.id, userId))
        .returning({
          id: adminUsers.id,
          email: adminUsers.email,
          name: adminUsers.name,
          role: adminUsers.role,
          permissions: adminUsers.permissions,
          isActive: adminUsers.isActive,
          mustChangePassword: adminUsers.mustChangePassword,
          lastLoginAt: adminUsers.lastLoginAt,
          createdAt: adminUsers.createdAt,
        });

      if (!updated) {
        throw new NotFoundError('User not found');
      }

      if (!nextIsActive) {
        await revokeAllSessionsForUser(userId);
      } else {
        await invalidateUserSessionCaches({ orm, redis }, userId);
      }

      await recordAuditLog(orm, {
        actorId: ctx.actorId,
        action: 'access.user_updated',
        entityType: 'admin_user',
        entityId: userId,
        diffSummary: { fields: Object.keys(patch), role: updated.role, isActive: updated.isActive },
        ipAddress: ctx.ipAddress,
      });

      return { user: serializeUser(updated, nextIsActive ? 0 : 0) };
    },

    async resetPassword(userId, password, ctx) {
      const [existing] = await orm
        .select({ id: adminUsers.id, email: adminUsers.email })
        .from(adminUsers)
        .where(eq(adminUsers.id, userId))
        .limit(1);

      if (!existing) {
        throw new NotFoundError('User not found');
      }

      const temporaryPassword = password ?? generateTempPassword();
      const passwordHash = await hashPassword(temporaryPassword);

      await orm
        .update(adminUsers)
        .set({ passwordHash, mustChangePassword: true, updatedAt: new Date() })
        .where(eq(adminUsers.id, userId));

      await revokeAllSessionsForUser(userId);

      await recordAuditLog(orm, {
        actorId: ctx.actorId,
        action: 'access.password_reset',
        entityType: 'admin_user',
        entityId: userId,
        diffSummary: { email: existing.email },
        ipAddress: ctx.ipAddress,
      });

      return { ok: true as const, temporaryPassword };
    },

    async deleteUser(userId, ctx) {
      if (userId === ctx.actorId) {
        throw new BadRequestError('Cannot delete your own account');
      }

      const [existing] = await orm
        .select({
          id: adminUsers.id,
          email: adminUsers.email,
          role: adminUsers.role,
          isActive: adminUsers.isActive,
        })
        .from(adminUsers)
        .where(eq(adminUsers.id, userId))
        .limit(1);

      if (!existing) {
        throw new NotFoundError('User not found');
      }

      if (existing.role === 'founder' && existing.isActive) {
        throw new BadRequestError('Cannot delete an active founder account');
      }

      await revokeAllSessionsForUser(userId);
      await orm.delete(adminUsers).where(eq(adminUsers.id, userId));

      await recordAuditLog(orm, {
        actorId: ctx.actorId,
        action: 'access.user_deleted',
        entityType: 'admin_user',
        entityId: userId,
        diffSummary: { email: existing.email },
        ipAddress: ctx.ipAddress,
      });
    },
  };
}
