import type { Env } from '@/config/env';
import type { DbClient } from '@/lib/db';
import type { RedisClient } from '@/lib/redis';
import type { CatalogService } from '@/modules/catalog/catalog.service';
import type { FeedbackService } from '@/modules/feedback/feedback.service';
import type { ListingsService } from '@/modules/listings/listings.service';
import type { TeamService } from '@/modules/team/team.service';
import type { UtilitiesService } from '@/modules/utilities/utilities.service';

declare module 'fastify' {
  interface FastifyInstance {
    env: Env;
    db: DbClient | null;
    redis: RedisClient | null;
    catalogService: CatalogService | null;
    listingsService: ListingsService | null;
    utilitiesService: UtilitiesService | null;
    feedbackService: FeedbackService | null;
    teamService: TeamService | null;
  }
}
