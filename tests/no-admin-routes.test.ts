import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '@/app';
import { loadEnv } from '@/config/env';

describe('Main backend is public-only (no admin/auth surface) and serves shared uploads', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  let tmpUploadsDir: string;

  beforeAll(async () => {
    tmpUploadsDir = await mkdtemp(path.join(os.tmpdir(), 'lo-public-uploads-'));
    await mkdir(path.join(tmpUploadsDir, 'rgpv', 'diagram'), { recursive: true });
    // Minimal 1x1 PNG header bytes (content-type comes from extension allowlist)
    await writeFile(
      path.join(tmpUploadsDir, 'rgpv', 'diagram', 'sample.png'),
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    await writeFile(path.join(tmpUploadsDir, 'secret.svg'), '<svg/>');

    const env = loadEnv({
      NODE_ENV: 'test',
      PORT: '4000',
      HOST: '127.0.0.1',
      LOG_LEVEL: 'silent',
      DATABASE_URL: 'postgresql://lastoption_public:pass@localhost:5432/lastoption',
      REDIS_URL: 'redis://localhost:6379',
      COOKIE_SECRET: 'test-cookie-secret-that-is-over-32-chars',
      CORS_ORIGINS: 'http://localhost:3000',
      INTERNAL_SSR_API_KEY: 'test-internal-ssr-key-123',
      TRUST_PROXY_HOPS: '0',
      UPLOADS_DIR: tmpUploadsDir,
    });

    app = await buildApp({ env, skipExternalConnections: true });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await rm(tmpUploadsDir, { recursive: true, force: true });
  });

  it('returns 404 for every /v1/admin/* and /v1/auth/* route (even with cookies or x-internal-key)', async () => {
    const urls = [
      '/v1/auth/me',
      '/v1/auth/login',
      '/v1/auth/sessions',
      '/v1/admin/subjects',
      '/v1/admin/overview',
      '/v1/admin/access/users',
      '/v1/admin/access/catalog',
      '/v1/admin/ops/overview',
      '/v1/admin/ops/audit-logs',
      '/v1/admin/feedback',
      '/v1/admin/import',
      '/v1/admin/media/presign',
      '/v1/admin/media/local',
      '/v1/admin/team',
    ];

    for (const url of urls) {
      const res = await app.inject({
        method: url.includes('login') || url.includes('presign') ? 'POST' : 'GET',
        url,
        headers: {
          cookie: 'lo_admin_session=forged-token',
          'x-internal-key': 'test-internal-ssr-key-123',
          origin: 'http://localhost:3000',
        },
      });
      expect(res.statusCode, url).toBe(404);

      // Direct non-browser request (no Origin header) also gets 404, never 401/403 revealing admin existence
      const noOrigin = await app.inject({ method: 'GET', url });
      expect(noOrigin.statusCode, `${url} (no origin)`).toBe(404);
    }
  });

  it('rejects admin frontend origin via CORS on main backend', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/catalog/branches',
      headers: { origin: 'http://localhost:3001' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('serves allowed files from shared UPLOADS_DIR and blocks traversal/disallowed extensions', async () => {
    const ok = await app.inject({ method: 'GET', url: '/v1/uploads/rgpv/diagram/sample.png' });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['content-type']).toContain('image/png');
    expect(ok.headers['x-content-type-options']).toBe('nosniff');

    const svg = await app.inject({ method: 'GET', url: '/v1/uploads/secret.svg' });
    expect(svg.statusCode).toBe(404);

    const traversal = await app.inject({
      method: 'GET',
      url: '/v1/uploads/..%2F..%2Fpackage.json',
    });
    expect([400, 404]).toContain(traversal.statusCode);
  });
});
