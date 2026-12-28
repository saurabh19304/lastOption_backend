import { asc, eq } from 'drizzle-orm';
import { type TeamMemberLinks, teamMembers } from '@/db/schema/ops';
import { recordAuditLog } from '@/lib/audit';
import {
  CACHE_KEYS,
  CACHE_TTL_SECONDS,
  type CacheClient,
  invalidateCacheKeys,
  withCache,
} from '@/lib/cache';
import type { DbClient } from '@/lib/db';
import { ConflictError, NotFoundError } from '@/lib/errors';
import type { Revalidator } from '@/lib/revalidate';
import type { CreateTeamMemberInput, UpdateTeamMemberInput } from './team.schema';

export interface TeamMutationContext {
  actorId: string;
  ipAddress: string | null;
}

export interface TeamMemberRecord {
  id: string;
  slug: string;
  name: string;
  role: string;
  craft: string;
  ownership: string;
  bio: string;
  photoUrl: string | null;
  photoStorageKey: string | null;
  initials: string;
  tier: 'core' | 'operations';
  links: TeamMemberLinks;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

function serializeMember(row: typeof teamMembers.$inferSelect): TeamMemberRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    role: row.role,
    craft: row.craft,
    ownership: row.ownership,
    bio: row.bio,
    photoUrl: row.photoUrl,
    photoStorageKey: row.photoStorageKey,
    initials: row.initials,
    tier: row.tier === 'operations' ? 'operations' : 'core',
    links: row.links ?? {},
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface TeamServiceDeps {
  orm: DbClient['orm'];
  redis: CacheClient;
  revalidator: Revalidator;
}

export function createTeamService(deps: TeamServiceDeps) {
  const { orm, redis, revalidator } = deps;

  async function refreshTeamCaches(): Promise<void> {
    await invalidateCacheKeys(redis, [CACHE_KEYS.team]);
    await revalidator.revalidate({ tags: ['team'], paths: ['/about'] });
  }

  return {
    async listPublic(): Promise<{ members: TeamMemberRecord[] }> {
      return withCache(redis, CACHE_KEYS.team, CACHE_TTL_SECONDS.team, async () => {
        const rows = await orm
          .select()
          .from(teamMembers)
          .where(eq(teamMembers.isActive, true))
          .orderBy(asc(teamMembers.sortOrder), asc(teamMembers.createdAt));
        return { members: rows.map(serializeMember) };
      });
    },

    async listAdmin(): Promise<{ members: TeamMemberRecord[] }> {
      const rows = await orm
        .select()
        .from(teamMembers)
        .orderBy(asc(teamMembers.sortOrder), asc(teamMembers.createdAt));
      return { members: rows.map(serializeMember) };
    },

    async createMember(
      input: CreateTeamMemberInput,
      ctx: TeamMutationContext,
    ): Promise<{ member: TeamMemberRecord }> {
      const [existing] = await orm
        .select({ id: teamMembers.id })
        .from(teamMembers)
        .where(eq(teamMembers.slug, input.slug))
        .limit(1);
      if (existing) {
        throw new ConflictError(`Team member slug "${input.slug}" already exists`);
      }

      const created = await orm.transaction(async (tx) => {
        const [row] = await tx
          .insert(teamMembers)
          .values({
            slug: input.slug,
            name: input.name,
            role: input.role,
            craft: input.craft,
            ownership: input.ownership,
            bio: input.bio,
            photoUrl: input.photoUrl ?? null,
            photoStorageKey: input.photoStorageKey ?? null,
            initials: input.initials,
            tier: input.tier,
            links: input.links,
            sortOrder: input.sortOrder,
            isActive: input.isActive,
          })
          .returning();

        if (!row) {
          throw new ConflictError('Could not create team member');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'team.create',
          entityType: 'team_member',
          entityId: row.id,
          diffSummary: { slug: row.slug, name: row.name },
          ipAddress: ctx.ipAddress,
        });

        return row;
      });

      await refreshTeamCaches();
      return { member: serializeMember(created) };
    },

    async updateMember(
      id: string,
      input: UpdateTeamMemberInput,
      ctx: TeamMutationContext,
    ): Promise<{ member: TeamMemberRecord }> {
      const updated = await orm.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(teamMembers)
          .where(eq(teamMembers.id, id))
          .limit(1);
        if (!existing) {
          throw new NotFoundError('Team member not found');
        }

        if (input.slug && input.slug !== existing.slug) {
          const [dupe] = await tx
            .select({ id: teamMembers.id })
            .from(teamMembers)
            .where(eq(teamMembers.slug, input.slug))
            .limit(1);
          if (dupe) {
            throw new ConflictError(`Team member slug "${input.slug}" already exists`);
          }
        }

        const [row] = await tx
          .update(teamMembers)
          .set({
            ...(input.slug !== undefined ? { slug: input.slug } : {}),
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.role !== undefined ? { role: input.role } : {}),
            ...(input.craft !== undefined ? { craft: input.craft } : {}),
            ...(input.ownership !== undefined ? { ownership: input.ownership } : {}),
            ...(input.bio !== undefined ? { bio: input.bio } : {}),
            ...(input.photoUrl !== undefined ? { photoUrl: input.photoUrl } : {}),
            ...(input.photoStorageKey !== undefined
              ? { photoStorageKey: input.photoStorageKey }
              : {}),
            ...(input.initials !== undefined ? { initials: input.initials } : {}),
            ...(input.tier !== undefined ? { tier: input.tier } : {}),
            ...(input.links !== undefined ? { links: input.links } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
            updatedAt: new Date(),
          })
          .where(eq(teamMembers.id, id))
          .returning();

        if (!row) {
          throw new NotFoundError('Team member not found');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'team.update',
          entityType: 'team_member',
          entityId: row.id,
          diffSummary: { slug: row.slug, fields: Object.keys(input) },
          ipAddress: ctx.ipAddress,
        });

        return row;
      });

      await refreshTeamCaches();
      return { member: serializeMember(updated) };
    },

    async deleteMember(id: string, ctx: TeamMutationContext): Promise<void> {
      await orm.transaction(async (tx) => {
        const [deleted] = await tx
          .delete(teamMembers)
          .where(eq(teamMembers.id, id))
          .returning({ id: teamMembers.id, slug: teamMembers.slug });
        if (!deleted) {
          throw new NotFoundError('Team member not found');
        }
        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'team.delete',
          entityType: 'team_member',
          entityId: deleted.id,
          diffSummary: { slug: deleted.slug },
          ipAddress: ctx.ipAddress,
        });
      });

      await refreshTeamCaches();
    },

    async reorderMembers(
      ids: string[],
      ctx: TeamMutationContext,
    ): Promise<{ members: TeamMemberRecord[] }> {
      await orm.transaction(async (tx) => {
        for (let i = 0; i < ids.length; i += 1) {
          const memberId = ids[i];
          if (!memberId) continue;
          await tx
            .update(teamMembers)
            .set({ sortOrder: i, updatedAt: new Date() })
            .where(eq(teamMembers.id, memberId));
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'team.reorder',
          entityType: 'team_member',
          entityId: ids[0] ?? 'bulk',
          diffSummary: { count: ids.length },
          ipAddress: ctx.ipAddress,
        });
      });

      await refreshTeamCaches();
      return this.listAdmin();
    },
  };
}

export type TeamService = ReturnType<typeof createTeamService>;
