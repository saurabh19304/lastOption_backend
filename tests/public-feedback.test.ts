import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '@/app';
import { loadEnv } from '@/config/env';
import { sha256Hex } from '@/lib/crypto';
import { createMailer } from '@/lib/mailer';
import type { FeedbackService } from '@/modules/feedback/feedback.service';

function makeTestEnv() {
  return loadEnv({
    NODE_ENV: 'test',
    PORT: '4000',
    HOST: '127.0.0.1',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'postgresql://lastoption_public:lastoption@localhost:5432/lastoption',
    REDIS_URL: 'redis://localhost:6379',
    COOKIE_SECRET: 'test-cookie-secret-that-is-over-32-chars',
    CORS_ORIGINS: 'http://localhost:3000',
    INTERNAL_SSR_API_KEY: 'test-internal-ssr-key',
    TRUST_PROXY_HOPS: '1',
  });
}

function makeFixtures(cookieSecret: string) {
  const stored: Array<{ id: string; category: string; ipHash: string; message: string }> = [];

  const feedbackService: FeedbackService = {
    async submitFeedback(input, meta) {
      if (input.website && input.website.trim().length > 0) {
        return { id: randomUUID(), accepted: true };
      }
      const id = randomUUID();
      stored.push({
        id,
        category: input.category,
        ipHash: sha256Hex(`${cookieSecret}:${meta.ipAddress ?? 'unknown'}`),
        message: input.message,
      });
      return { id, accepted: true };
    },
    async submitContact(input, meta) {
      if (input.website && input.website.trim().length > 0) {
        return { id: randomUUID(), accepted: true };
      }
      const id = randomUUID();
      stored.push({
        id,
        category: 'contact',
        ipHash: sha256Hex(`${cookieSecret}:${meta.ipAddress ?? 'unknown'}`),
        message: `[${input.name}] ${input.subject}\n\n${input.message}`,
      });
      return { id, accepted: true };
    },
  };

  return { stored, feedbackService };
}

describe('Public feedback & contact endpoints (public-only backend)', () => {
  it('POST /v1/public/feedback returns 201, hashes IP, and validates short messages', async () => {
    const env = makeTestEnv();
    const fixtures = makeFixtures(env.COOKIE_SECRET);
    const app = await buildApp({
      env,
      feedbackService: fixtures.feedbackService,
      skipExternalConnections: true,
    });
    try {
      const bad = await app.inject({
        method: 'POST',
        url: '/v1/public/feedback',
        payload: { category: 'bug', message: 'short' },
      });
      expect(bad.statusCode).toBe(400);
      expect(bad.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_ERROR');

      const ok = await app.inject({
        method: 'POST',
        url: '/v1/public/feedback',
        payload: {
          category: 'wrong-answer',
          subjectCode: 'cs-701',
          message: 'Question 2 answer has a typo in the diagram label.',
        },
      });
      expect(ok.statusCode).toBe(201);
      expect(ok.json<{ accepted: boolean }>().accepted).toBe(true);
      expect(fixtures.stored).toHaveLength(1);
      expect(fixtures.stored[0]?.ipHash).toHaveLength(64);
      expect(fixtures.stored[0]?.ipHash).not.toContain('127.0.0.1');
    } finally {
      await app.close();
    }
  });

  it('silently accepts honeypot spam without persisting', async () => {
    const env = makeTestEnv();
    const fixtures = makeFixtures(env.COOKIE_SECRET);
    const app = await buildApp({
      env,
      feedbackService: fixtures.feedbackService,
      skipExternalConnections: true,
    });
    try {
      const spam = await app.inject({
        method: 'POST',
        url: '/v1/public/feedback',
        payload: {
          category: 'bug',
          message: 'Buy cheap backlinks from my spam site right now!',
          website: 'http://spam.bot',
        },
      });
      expect(spam.statusCode).toBe(201);
      expect(spam.json<{ accepted: boolean }>().accepted).toBe(true);
      expect(fixtures.stored).toHaveLength(0);
    } finally {
      await app.close();
    }
  });

  it('enforces 5 req / 1 hour rate limit on POST /v1/public/contact', async () => {
    const env = makeTestEnv();
    const fixtures = makeFixtures(env.COOKIE_SECRET);
    const app = await buildApp({
      env,
      feedbackService: fixtures.feedbackService,
      skipExternalConnections: true,
    });
    const payload = {
      name: 'Student Name',
      email: 'student@example.com',
      subject: 'Need CS-601 PYQs',
      message: 'Please add Dec 2024 scanned paper for CS-601.',
    };
    try {
      for (let i = 0; i < 5; i += 1) {
        expect(
          (await app.inject({ method: 'POST', url: '/v1/public/contact', payload })).statusCode,
        ).toBe(201);
      }
      const sixth = await app.inject({ method: 'POST', url: '/v1/public/contact', payload });
      expect(sixth.statusCode).toBe(429);
      expect(sixth.json<{ error: { code: string } }>().error.code).toBe('RATE_LIMITED');
    } finally {
      await app.close();
    }
  });
});

describe('createMailer', () => {
  it('gracefully skips when RESEND_API_KEY is unset', async () => {
    const logger = { warn: vi.fn() };
    const mailer = createMailer(
      { RESEND_API_KEY: undefined, CONTACT_INBOX_EMAIL: undefined },
      logger,
    );
    const result = await mailer.notifyFeedback({
      id: 'fb-1',
      category: 'bug',
      message: 'Something broke',
    });
    expect(result).toEqual({ sent: false, skipped: true });
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
