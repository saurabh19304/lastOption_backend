import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { type Env, loadEnv } from '@/config/env';
import { createDb, type DbClient } from '@/lib/db';
import { createMailer, type Mailer } from '@/lib/mailer';
import { createR2Client, type R2Client } from '@/lib/r2';
import { createRedis, type RedisClient } from '@/lib/redis';
import { createRevalidator, type Revalidator } from '@/lib/revalidate';
import { adminAccessRoutes } from '@/modules/admin-access/admin-access.routes';
import {
  type AdminAccessService,
  createAdminAccessService,
} from '@/modules/admin-access/admin-access.service';
import { adminContentRoutes } from '@/modules/admin-content/admin-content.routes';
import {
  type AdminContentService,
  createAdminContentService,
} from '@/modules/admin-content/admin-content.service';
import { adminFeedbackRoutes } from '@/modules/admin-feedback/admin-feedback.routes';
import {
  type AdminFeedbackService,
  createAdminFeedbackService,
} from '@/modules/admin-feedback/admin-feedback.service';
import { adminImportRoutes } from '@/modules/admin-import/admin-import.routes';
import {
  type AdminImportService,
  createAdminImportService,
} from '@/modules/admin-import/admin-import.service';
import { adminMediaRoutes } from '@/modules/admin-media/admin-media.routes';
import {
  type AdminMediaService,
  createAdminMediaService,
} from '@/modules/admin-media/admin-media.service';
import {
  localMediaUploadRoutes,
  publicUploadsRoutes,
} from '@/modules/admin-media/local-upload.routes';
import { adminOpsRoutes } from '@/modules/admin-ops/admin-ops.routes';
import { type AdminOpsService, createAdminOpsService } from '@/modules/admin-ops/admin-ops.service';
import { authRoutes } from '@/modules/auth/auth.routes';
import { type AuthService, createAuthService } from '@/modules/auth/auth.service';
import { catalogRoutes } from '@/modules/catalog/catalog.routes';
import { type CatalogService, createCatalogService } from '@/modules/catalog/catalog.service';
import { feedbackRoutes } from '@/modules/feedback/feedback.routes';
import { createFeedbackService, type FeedbackService } from '@/modules/feedback/feedback.service';
import { healthRoutes } from '@/modules/health/health.routes';
import { listingsRoutes } from '@/modules/listings/listings.routes';
import { createListingsService, type ListingsService } from '@/modules/listings/listings.service';
import { teamAdminRoutes, teamPublicRoutes } from '@/modules/team/team.routes';
import { createTeamService, type TeamService } from '@/modules/team/team.service';
import { utilitiesRoutes } from '@/modules/utilities/utilities.routes';
import {
  createUtilitiesService,
  type UtilitiesService,
} from '@/modules/utilities/utilities.service';
import { registerErrorHandler } from '@/plugins/error-handler';
import { registerRateLimit } from '@/plugins/rate-limit';
import { registerSecurity } from '@/plugins/security';
import { registerSwagger } from '@/plugins/swagger';

export interface BuildAppOptions {
  env?: Env;
  db?: DbClient;
  redis?: RedisClient;
  r2?: R2Client;
  revalidator?: Revalidator;
  mailer?: Mailer;
  authService?: AuthService;
  catalogService?: CatalogService;
  listingsService?: ListingsService;
  utilitiesService?: UtilitiesService;
  adminContentService?: AdminContentService;
  adminMediaService?: AdminMediaService;
  adminImportService?: AdminImportService;
  feedbackService?: FeedbackService;
  adminFeedbackService?: AdminFeedbackService;
  adminOpsService?: AdminOpsService;
  adminAccessService?: AdminAccessService;
  teamService?: TeamService;
  skipExternalConnections?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const env = options.env ?? loadEnv();

  const ownsDb = !options.db && !options.skipExternalConnections;
  const ownsRedis = !options.redis && !options.skipExternalConnections;

  const db = options.db ?? (ownsDb ? createDb(env.DATABASE_URL) : null);
  const redis = options.redis ?? (ownsRedis ? createRedis(env.REDIS_URL) : null);
  const cacheClient = redis?.client ?? null;

  const app = Fastify({
    trustProxy: env.TRUST_PROXY_HOPS > 0 ? (_address, hop) => hop <= env.TRUST_PROXY_HOPS : false,
    bodyLimit: 1_048_576,
    requestIdHeader: 'x-request-id',
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
            redact: {
              paths: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.token'],
              censor: '[REDACTED]',
            },
            transport:
              env.NODE_ENV === 'development'
                ? {
                    target: 'pino-pretty',
                    options: { colorize: true, translateTime: 'HH:MM:ss.l' },
                  }
                : undefined,
          },
  }).withTypeProvider<ZodTypeProvider>();

  const r2 = options.r2 ?? createR2Client(env);
  const revalidator = options.revalidator ?? createRevalidator(env, app.log);
  const mailer = options.mailer ?? createMailer(env, app.log);

  const authService =
    options.authService ?? (db ? createAuthService({ orm: db.orm, redis: cacheClient }) : null);
  const catalogService =
    options.catalogService ??
    (db ? createCatalogService({ orm: db.orm, redis: cacheClient }) : null);
  const listingsService =
    options.listingsService ??
    (db ? createListingsService({ orm: db.orm, redis: cacheClient }) : null);
  const utilitiesService =
    options.utilitiesService ??
    (db ? createUtilitiesService({ orm: db.orm, redis: cacheClient }) : null);
  const adminContentService =
    options.adminContentService ??
    (db ? createAdminContentService({ orm: db.orm, redis: cacheClient, revalidator }) : null);
  const adminMediaService =
    options.adminMediaService ?? (db ? createAdminMediaService({ orm: db.orm, r2 }) : null);
  const adminImportService =
    options.adminImportService ??
    (db ? createAdminImportService({ orm: db.orm, redis: cacheClient, revalidator }) : null);
  const feedbackService =
    options.feedbackService ?? (db ? createFeedbackService({ orm: db.orm, env, mailer }) : null);
  const adminFeedbackService =
    options.adminFeedbackService ?? (db ? createAdminFeedbackService({ orm: db.orm }) : null);
  const adminOpsService =
    options.adminOpsService ??
    (db ? createAdminOpsService({ orm: db.orm, redis: cacheClient, revalidator }) : null);
  const adminAccessService =
    options.adminAccessService ??
    (db ? createAdminAccessService({ orm: db.orm, redis: cacheClient }) : null);
  const teamService =
    options.teamService ??
    (db ? createTeamService({ orm: db.orm, redis: cacheClient, revalidator }) : null);

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.decorate('env', env);
  app.decorate('db', db);
  app.decorate('redis', redis);
  app.decorate('authService', authService);
  app.decorate('catalogService', catalogService);
  app.decorate('listingsService', listingsService);
  app.decorate('utilitiesService', utilitiesService);
  app.decorate('adminContentService', adminContentService);
  app.decorate('adminMediaService', adminMediaService);
  app.decorate('adminImportService', adminImportService);
  app.decorate('feedbackService', feedbackService);
  app.decorate('adminFeedbackService', adminFeedbackService);
  app.decorate('adminOpsService', adminOpsService);
  app.decorate('adminAccessService', adminAccessService);
  app.decorate('teamService', teamService);

  registerErrorHandler(app);
  await registerSecurity(app);
  await registerRateLimit(app);
  await registerSwagger(app);

  await app.register(healthRoutes);
  await app.register(authRoutes, { prefix: '/v1/auth' });
  await app.register(catalogRoutes, { prefix: '/v1/catalog' });
  await app.register(listingsRoutes, { prefix: '/v1/listings' });
  await app.register(teamPublicRoutes, { prefix: '/v1/team' });
  await app.register(utilitiesRoutes, { prefix: '/v1/utilities' });
  await app.register(feedbackRoutes, { prefix: '/v1/public' });
  await app.register(adminContentRoutes, { prefix: '/v1/admin' });
  await app.register(adminMediaRoutes, { prefix: '/v1/admin/media' });
  await app.register(localMediaUploadRoutes, { prefix: '/v1/admin/media' });
  await app.register(publicUploadsRoutes, { prefix: '/v1/uploads' });
  await app.register(adminImportRoutes, { prefix: '/v1/admin/import' });
  await app.register(adminFeedbackRoutes, { prefix: '/v1/admin/feedback' });
  await app.register(adminOpsRoutes, { prefix: '/v1/admin/ops' });
  await app.register(adminAccessRoutes, { prefix: '/v1/admin/access' });
  await app.register(teamAdminRoutes, { prefix: '/v1/admin/team' });

  app.addHook('onClose', async () => {
    const cleanups: Promise<unknown>[] = [];
    if (ownsDb && db) {
      cleanups.push(db.closeDb());
    }
    if (ownsRedis && redis) {
      cleanups.push(redis.closeRedis());
    }
    await Promise.allSettled(cleanups);
  });

  return app;
}
