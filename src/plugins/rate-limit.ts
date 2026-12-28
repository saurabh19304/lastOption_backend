import { timingSafeEqual } from 'node:crypto';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, FastifyRequest } from 'fastify';

function hasValidInternalKey(req: FastifyRequest, expectedKey: string): boolean {
  const header = req.headers['x-internal-key'];
  if (typeof header !== 'string' || header.length === 0) {
    return false;
  }
  const providedBuf = Buffer.from(header);
  const expectedBuf = Buffer.from(expectedKey);
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

export async function registerRateLimit(app: FastifyInstance): Promise<void> {
  const redisClient = app.redis?.client;
  const useMemoryFallback = !redisClient && app.env.NODE_ENV === 'test';

  await app.register(rateLimit, {
    global: true,
    max: 120,
    timeWindow: '1 minute',
    redis: useMemoryFallback ? undefined : redisClient,
    skipOnError: app.env.NODE_ENV !== 'production',
    allowList(req) {
      const path = req.url.split('?')[0];
      if (path === '/health/live') {
        return true;
      }
      return hasValidInternalKey(req, app.env.INTERNAL_SSR_API_KEY);
    },
    errorResponseBuilder(_req, context) {
      return {
        statusCode: 429,
        code: 'RATE_LIMITED',
        message: `Rate limit exceeded. Retry in ${Math.ceil(context.ttl / 1000)}s.`,
      };
    },
  });
}
