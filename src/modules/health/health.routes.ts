import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const liveResponseSchema = z.object({
  status: z.literal('ok'),
  uptimeSeconds: z.number(),
  timestamp: z.string(),
});

const readyResponseSchema = z.object({
  status: z.enum(['ready', 'degraded']),
  services: z.object({
    postgres: z.enum(['ok', 'down']),
    redis: z.enum(['ok', 'down']),
  }),
  timestamp: z.string(),
});

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/health/live',
    {
      schema: {
        tags: ['Health'],
        summary: 'Liveness probe',
        response: {
          200: liveResponseSchema,
        },
      },
    },
    async (_req, reply) => {
      return reply.code(200).send({
        status: 'ok' as const,
        uptimeSeconds: Math.round(process.uptime() * 100) / 100,
        timestamp: new Date().toISOString(),
      });
    },
  );

  app.get(
    '/health/ready',
    {
      schema: {
        tags: ['Health'],
        summary: 'Readiness probe verifying Postgres and Redis connectivity',
        response: {
          200: readyResponseSchema,
          503: readyResponseSchema,
        },
      },
    },
    async (_req, reply) => {
      const [dbResult, redisResult] = await Promise.allSettled([
        app.db ? app.db.checkDbHealth() : Promise.resolve(false),
        app.redis ? app.redis.checkRedisHealth() : Promise.resolve(false),
      ]);

      const postgresOk = dbResult.status === 'fulfilled' && dbResult.value;
      const redisOk = redisResult.status === 'fulfilled' && redisResult.value;
      const allHealthy = postgresOk && redisOk;

      const payload = {
        status: allHealthy ? ('ready' as const) : ('degraded' as const),
        services: {
          postgres: postgresOk ? ('ok' as const) : ('down' as const),
          redis: redisOk ? ('ok' as const) : ('down' as const),
        },
        timestamp: new Date().toISOString(),
      };

      return reply.code(allHealthy ? 200 : 503).send(payload);
    },
  );
}
