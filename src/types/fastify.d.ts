import type { Env } from '@/config/env';
import type { DbClient } from '@/lib/db';
import type { RedisClient } from '@/lib/redis';
import type { AdminContentService } from '@/modules/admin-content/admin-content.service';
import type { AdminImportService } from '@/modules/admin-import/admin-import.service';
import type { AdminMediaService } from '@/modules/admin-media/admin-media.service';
import type { AdminSessionUser } from '@/modules/auth/auth.schema';
import type { AuthService } from '@/modules/auth/auth.service';
import type { CatalogService } from '@/modules/catalog/catalog.service';
import type { ListingsService } from '@/modules/listings/listings.service';
import type { UtilitiesService } from '@/modules/utilities/utilities.service';

declare module 'fastify' {
  interface FastifyInstance {
    env: Env;
    db: DbClient | null;
    redis: RedisClient | null;
    authService: AuthService | null;
    catalogService: CatalogService | null;
    listingsService: ListingsService | null;
    utilitiesService: UtilitiesService | null;
    adminContentService: AdminContentService | null;
    adminMediaService: AdminMediaService | null;
    adminImportService: AdminImportService | null;
  }

  interface FastifyRequest {
    adminUser?: AdminSessionUser;
    adminSessionId?: string;
  }
}
