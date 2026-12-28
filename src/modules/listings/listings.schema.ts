import { z } from 'zod';

export const listingSlotSchema = z.enum(['popular_now', 'recently_indexed', 'featured_hub']);

export const listingsQuerySchema = z.object({
  slot: listingSlotSchema.optional(),
});

export const listingItemSchema = z.object({
  id: z.string(),
  slot: listingSlotSchema,
  customBadge: z.string().nullable(),
  sortOrder: z.number(),
  subject: z.object({
    slug: z.string(),
    code: z.string(),
    title: z.string(),
    canonicalBranchSlug: z.string(),
    canonicalSemester: z.number(),
    papersChecked: z.number(),
    repeatRatePercent: z.number(),
    lastVerifiedAt: z.string().nullable(),
  }),
});

export const listingsResponseSchema = z.object({
  popularNow: z.array(listingItemSchema),
  recentlyIndexed: z.array(listingItemSchema),
  featuredHub: z.array(listingItemSchema),
});

export type ListingSlot = z.infer<typeof listingSlotSchema>;
export type ListingItem = z.infer<typeof listingItemSchema>;
export type ListingsResponse = z.infer<typeof listingsResponseSchema>;
