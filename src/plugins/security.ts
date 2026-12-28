import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import type { FastifyInstance } from 'fastify';
import { ForbiddenError } from '@/lib/errors';

export async function registerSecurity(app: FastifyInstance): Promise<void> {
  const allowedOrigins = new Set(app.env.CORS_ORIGINS);

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  await app.register(cors, {
    credentials: true,
    origin(origin, callback) {
      // Allow server-to-server / curl / health probes with no Origin header
      if (!origin) {
        callback(null, true);
        return;
      }
      if (allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(new ForbiddenError(`Origin ${origin} is not allowed by CORS`), false);
    },
  });

  await app.register(cookie, {
    secret: app.env.COOKIE_SECRET,
  });
}
