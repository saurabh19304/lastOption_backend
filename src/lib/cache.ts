import type Redis from 'ioredis';

export type CacheClient = Pick<Redis, 'get' | 'set' | 'del'> | null;

export const CACHE_TTL_SECONDS = {
  universities: 300,
  courses: 300,
  branches: 300,
  branchDetail: 300,
  semesterDetail: 300,
  subjectDetail: 300,
  sitemap: 600,
  listings: 180,
  team: 300,
  cgpaPresets: 600,
  timetable: 300,
} as const;

export const CACHE_KEYS = {
  universities: 'cat:universities',
  courses: (universitySlug?: string) => `cat:courses:${universitySlug ?? 'all'}`,
  branches: 'cat:branches',
  branchDetail: (branchSlug: string) => `cat:branch:${branchSlug}`,
  semesterDetail: (branchSlug: string, sem: number) => `cat:sem:${branchSlug}:${sem}`,
  subjectDetail: (slug: string) => `cat:subject:${slug}`,
  sitemap: 'cat:sitemap',
  listings: 'list:public',
  team: 'team:public',
  cgpaPresets: (branchSlug: string, sem: number) => `util:cgpa:${branchSlug}:${sem}`,
  timetable: (branchSlug?: string, sem?: number) =>
    `util:tt:${branchSlug ?? 'all'}:${sem ?? 'all'}`,
} as const;

export async function withCache<T>(
  redis: CacheClient,
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>,
): Promise<T> {
  if (redis) {
    try {
      const cached = await redis.get(key);
      if (cached !== null) {
        return JSON.parse(cached) as T;
      }
    } catch {
      // Best-effort cache read; fall through to fetcher.
    }
  }

  const fresh = await fetcher();

  if (redis) {
    try {
      await redis.set(key, JSON.stringify(fresh), 'EX', ttlSeconds);
    } catch {
      // Best-effort cache write; never fail read path on Redis hiccup.
    }
  }

  return fresh;
}

export async function invalidateCacheKeys(redis: CacheClient, keys: string[]): Promise<void> {
  if (!redis || keys.length === 0) {
    return;
  }
  try {
    await redis.del(...keys);
  } catch {
    // Best-effort cache invalidation.
  }
}
