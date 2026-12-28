import { and, asc, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '@/db/schema';
import { featuredListings, subjects } from '@/db/schema';
import { CACHE_KEYS, CACHE_TTL_SECONDS, type CacheClient, withCache } from '@/lib/cache';
import type { ListingItem, ListingSlot, ListingsResponse } from './listings.schema';

export interface ListingsServiceDeps {
  orm: PostgresJsDatabase<typeof schema>;
  redis: CacheClient;
}

export interface ListingsService {
  getListings: (slot?: ListingSlot) => Promise<ListingsResponse>;
}

export function createListingsService(deps: ListingsServiceDeps): ListingsService {
  const { orm, redis } = deps;

  return {
    async getListings(slot) {
      const grouped = await withCache<ListingsResponse>(
        redis,
        CACHE_KEYS.listings,
        CACHE_TTL_SECONDS.listings,
        async () => {
          const rows = await orm
            .select({
              id: featuredListings.id,
              slot: featuredListings.slot,
              customBadge: featuredListings.customBadge,
              sortOrder: featuredListings.sortOrder,
              slug: subjects.slug,
              code: subjects.code,
              title: subjects.title,
              canonicalBranchSlug: subjects.canonicalBranchSlug,
              canonicalSemester: subjects.canonicalSemester,
              papersChecked: subjects.papersChecked,
              repeatRatePercent: subjects.repeatRatePercent,
              lastVerifiedAt: subjects.lastVerifiedAt,
            })
            .from(featuredListings)
            .innerJoin(subjects, eq(featuredListings.subjectId, subjects.id))
            .where(and(eq(featuredListings.isActive, true), eq(subjects.status, 'published')))
            .orderBy(asc(featuredListings.sortOrder));

          const popularNow: ListingItem[] = [];
          const recentlyIndexed: ListingItem[] = [];
          const featuredHub: ListingItem[] = [];

          for (const row of rows) {
            const item: ListingItem = {
              id: row.id,
              slot: row.slot,
              customBadge: row.customBadge,
              sortOrder: row.sortOrder,
              subject: {
                slug: row.slug,
                code: row.code,
                title: row.title,
                canonicalBranchSlug: row.canonicalBranchSlug,
                canonicalSemester: row.canonicalSemester,
                papersChecked: row.papersChecked,
                repeatRatePercent: row.repeatRatePercent,
                lastVerifiedAt: row.lastVerifiedAt ? row.lastVerifiedAt.toISOString() : null,
              },
            };

            if (row.slot === 'popular_now') {
              popularNow.push(item);
            } else if (row.slot === 'recently_indexed') {
              recentlyIndexed.push(item);
            } else {
              featuredHub.push(item);
            }
          }

          return { popularNow, recentlyIndexed, featuredHub };
        },
      );

      if (!slot) {
        return grouped;
      }

      return {
        popularNow: slot === 'popular_now' ? grouped.popularNow : [],
        recentlyIndexed: slot === 'recently_indexed' ? grouped.recentlyIndexed : [],
        featuredHub: slot === 'featured_hub' ? grouped.featuredHub : [],
      };
    },
  };
}
