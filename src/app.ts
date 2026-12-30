import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { type Env, loadEnv } from '@/config/env';
import { createDb, type DbClient } from '@/lib/db';
import { createMailer, type Mailer } from '@/lib/mailer';
import { createRedis, type RedisClient } from '@/lib/redis';
import { setUploadsDir } from '@/lib/uploads';
import { catalogRoutes } from '@/modules/catalog/catalog.routes';
import { type CatalogService, createCatalogService } from '@/modules/catalog/catalog.service';
import { feedbackRoutes } from '@/modules/feedback/feedback.routes';
import { createFeedbackService, type FeedbackService } from '@/modules/feedback/feedback.service';
import { healthRoutes } from '@/modules/health/health.routes';
import { listingsRoutes } from '@/modules/listings/listings.routes';
import { createListingsService, type ListingsService } from '@/modules/listings/listings.service';
import { teamPublicRoutes } from '@/modules/team/team.routes';
import { createTeamService, type TeamService } from '@/modules/team/team.service';
import { publicUploadsRoutes } from '@/modules/uploads/public-uploads.routes';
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
  mailer?: Mailer;
  catalogService?: CatalogService;
  listingsService?: ListingsService;
  utilitiesService?: UtilitiesService;
  feedbackService?: FeedbackService;
  teamService?: TeamService;
  skipExternalConnections?: boolean;
}

// Public API server: serves only lastOption_frontend.
// Admin & auth endpoints live exclusively on the separate owner-managed admin backend.
export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const env = options.env ?? loadEnv();

  const ownsDb = !options.db && !options.skipExternalConnections;
  const ownsRedis = !options.redis && !options.skipExternalConnections;

  const db = options.db ?? (ownsDb ? createDb(env.DATABASE_URL) : null);
  const redis = options.redis ?? (ownsRedis ? createRedis(env.REDIS_URL) : null);
  const cacheClient = redis?.client ?? null;

  setUploadsDir(env.UPLOADS_DIR && env.UPLOADS_DIR.length > 0 ? env.UPLOADS_DIR : path.resolve(process.cwd(), 'uploads'));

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

  const mailer = options.mailer ?? createMailer(env, app.log);

  const catalogService =
    options.catalogService ??
    (db ? createCatalogService({ orm: db.orm, redis: cacheClient }) : null);
  const listingsService =
    options.listingsService ??
    (db ? createListingsService({ orm: db.orm, redis: cacheClient }) : null);
  const utilitiesService =
    options.utilitiesService ??
    (db ? createUtilitiesService({ orm: db.orm, redis: cacheClient }) : null);
  const feedbackService =
    options.feedbackService ?? (db ? createFeedbackService({ orm: db.orm, env, mailer }) : null);
  const teamService =
    options.teamService ??
    (db ? createTeamService({ orm: db.orm, redis: cacheClient }) : null);

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.decorate('env', env);
  app.decorate('db', db);
  app.decorate('redis', redis);
  app.decorate('catalogService', catalogService);
  app.decorate('listingsService', listingsService);
  app.decorate('utilitiesService', utilitiesService);
  app.decorate('feedbackService', feedbackService);
  app.decorate('teamService', teamService);

  registerErrorHandler(app);
  await registerSecurity(app);
  await registerRateLimit(app);
  await registerSwagger(app);

  await app.register(healthRoutes);
  await app.register(catalogRoutes, { prefix: '/v1/catalog' });
  await app.register(listingsRoutes, { prefix: '/v1/listings' });
  await app.register(teamPublicRoutes, { prefix: '/v1/team' });
  await app.register(utilitiesRoutes, { prefix: '/v1/utilities' });
  await app.register(feedbackRoutes, { prefix: '/v1/public' });
  await app.register(publicUploadsRoutes, { prefix: '/v1/uploads' });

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
