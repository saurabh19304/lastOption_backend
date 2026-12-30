import { asc, eq } from 'drizzle-orm';
import { type TeamMemberLinks, teamMembers } from '@/db/schema/ops';
import { CACHE_KEYS, CACHE_TTL_SECONDS, type CacheClient, withCache } from '@/lib/cache';
import type { DbClient } from '@/lib/db';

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
}

export function createTeamService(deps: TeamServiceDeps) {
  const { orm, redis } = deps;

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
  };
}

export type TeamService = ReturnType<typeof createTeamService>;
