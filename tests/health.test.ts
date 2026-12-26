import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '@/app';
import { loadEnv } from '@/config/env';
import type { DbClient } from '@/lib/db';
import type { RedisClient } from '@/lib/redis';

function makeTestEnv() {
  return loadEnv({
    NODE_ENV: 'test',
    PORT: '4000',
    HOST: '127.0.0.1',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'postgresql://lastoption:lastoption@localhost:5432/lastoption',
    REDIS_URL: 'redis://localhost:6379',
    COOKIE_SECRET: 'test-cookie-secret-that-is-over-32-chars',
    CORS_ORIGINS: 'http://localhost:3000,https://lastoption.in',
    INTERNAL_SSR_API_KEY: 'test-internal-ssr-key',
    MAIN_SITE_REVALIDATE_SECRET: 'test-revalidate-secret',
    TRUST_PROXY_HOPS: '1',
  });
}

function makeMockDb(healthy: boolean): DbClient {
  return {
    sql: {} as DbClient['sql'],
    orm: {} as DbClient['orm'],
    checkDbHealth: vi.fn(async () => healthy),
    closeDb: vi.fn(async () => {}),
  };
}

function makeMockRedis(healthy: boolean): RedisClient {
  return {
    client: undefined as unknown as RedisClient['client'],
    checkRedisHealth: vi.fn(async () => healthy),
    closeRedis: vi.fn(async () => {}),
  };
}

describe('Phase 1 health & infrastructure', () => {
  it('GET /health/live returns 200 with ok status, uptimeSeconds, and timestamp', async () => {
    const app = await buildApp({ env: makeTestEnv(), skipExternalConnections: true });
    try {
      const res = await app.inject({ method: 'GET', url: '/health/live' });
      expect(res.statusCode).toBe(200);
      const body = res.json<{ status: string; uptimeSeconds: number; timestamp: string }>();
      expect(body.status).toBe('ok');
      expect(typeof body.uptimeSeconds).toBe('number');
      expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
    } finally {
      await app.close();
    }
  });

  it('GET /health/ready returns 200 when both Postgres and Redis are healthy', async () => {
    const app = await buildApp({
      env: makeTestEnv(),
      db: makeMockDb(true),
      redis: makeMockRedis(true),
    });
    try {
      const res = await app.inject({ method: 'GET', url: '/health/ready' });
      expect(res.statusCode).toBe(200);
      const body = res.json<{
        status: string;
        services: { postgres: string; redis: string };
        timestamp: string;
      }>();
      expect(body.status).toBe('ready');
      expect(body.services).toEqual({ postgres: 'ok', redis: 'ok' });
    } finally {
      await app.close();
    }
  });

  it('GET /health/ready returns 503 degraded when Redis is down', async () => {
    const app = await buildApp({
      env: makeTestEnv(),
      db: makeMockDb(true),
      redis: makeMockRedis(false),
    });
    try {
      const res = await app.inject({ method: 'GET', url: '/health/ready' });
      expect(res.statusCode).toBe(503);
      const body = res.json<{
        status: string;
        services: { postgres: string; redis: string };
      }>();
      expect(body.status).toBe('degraded');
      expect(body.services).toEqual({ postgres: 'ok', redis: 'down' });
    } finally {
      await app.close();
    }
  });

  it('returns 404 matching the unified error envelope for unknown routes', async () => {
    const app = await buildApp({ env: makeTestEnv(), skipExternalConnections: true });
    try {
      const res = await app.inject({ method: 'GET', url: '/does-not-exist' });
      expect(res.statusCode).toBe(404);
      const body = res.json<{ error: { code: string; message: string; requestId: string } }>();
      expect(body.error.code).toBe('NOT_FOUND');
      expect(typeof body.error.message).toBe('string');
      expect(typeof body.error.requestId).toBe('string');
      expect(body.error.requestId.length).toBeGreaterThan(0);
    } finally {
      await app.close();
    }
  });

  it('allows listed CORS origin and rejects unlisted origin', async () => {
    const app = await buildApp({ env: makeTestEnv(), skipExternalConnections: true });
    try {
      const allowed = await app.inject({
        method: 'GET',
        url: '/health/live',
        headers: { origin: 'https://lastoption.in' },
      });
      expect(allowed.statusCode).toBe(200);
      expect(allowed.headers['access-control-allow-origin']).toBe('https://lastoption.in');
      expect(allowed.headers['access-control-allow-credentials']).toBe('true');

      const blocked = await app.inject({
        method: 'GET',
        url: '/health/live',
        headers: { origin: 'https://evil.example' },
      });
      expect(blocked.statusCode).toBe(403);
      expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
      const body = blocked.json<{ error: { code: string } }>();
      expect(body.error.code).toBe('FORBIDDEN');
    } finally {
      await app.close();
    }
  });
});
