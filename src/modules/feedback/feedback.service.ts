import { randomUUID } from 'node:crypto';
import { eq, or, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type { Env } from '@/config/env';
import type * as schema from '@/db/schema';
import { feedbackItems, subjects } from '@/db/schema';
import { sha256Hex } from '@/lib/crypto';
import type { Mailer } from '@/lib/mailer';
import type { SubmitContactBody, SubmitFeedbackBody } from './feedback.schema';

export interface FeedbackServiceDeps {
  orm: PostgresJsDatabase<typeof schema>;
  env: Pick<Env, 'COOKIE_SECRET'>;
  mailer: Mailer;
}

export interface FeedbackMeta {
  ipAddress: string | null;
}

export interface FeedbackService {
  submitFeedback: (
    input: SubmitFeedbackBody,
    meta: FeedbackMeta,
  ) => Promise<{ id: string; accepted: true }>;
  submitContact: (
    input: SubmitContactBody,
    meta: FeedbackMeta,
  ) => Promise<{ id: string; accepted: true }>;
}

function hashClientIp(cookieSecret: string, ipAddress: string | null): string {
  return sha256Hex(`${cookieSecret}:${ipAddress ?? 'unknown'}`);
}

export function createFeedbackService(deps: FeedbackServiceDeps): FeedbackService {
  const { orm, env, mailer } = deps;

  return {
    async submitFeedback(input, meta) {
      if (input.website && input.website.trim().length > 0) {
        return { id: randomUUID(), accepted: true };
      }

      const ipHash = hashClientIp(env.COOKIE_SECRET, meta.ipAddress);
      let subjectId: string | null = null;

      if (input.subjectCode) {
        const lowerCode = input.subjectCode.toLowerCase();
        const [matched] = await orm
          .select({ id: subjects.id })
          .from(subjects)
          .where(or(eq(subjects.slug, lowerCode), sql`lower(${subjects.code}) = ${lowerCode}`))
          .limit(1);
        subjectId = matched?.id ?? null;
      }

      const [inserted] = await orm
        .insert(feedbackItems)
        .values({
          category: input.category,
          status: 'open',
          subjectId,
          subjectCode: input.subjectCode ?? null,
          branchSlug: input.branchSlug ?? null,
          semester: input.semester ?? null,
          message: input.message,
          reporterEmail: input.reporterEmail ?? null,
          pageUrl: input.pageUrl ?? null,
          ipHash,
        })
        .returning({ id: feedbackItems.id });

      const id = inserted?.id ?? randomUUID();

      void mailer.notifyFeedback({
        id,
        category: input.category,
        subjectCode: input.subjectCode ?? null,
        message: input.message,
        reporterEmail: input.reporterEmail ?? null,
        pageUrl: input.pageUrl ?? null,
      });

      return { id, accepted: true };
    },

    async submitContact(input, meta) {
      if (input.website && input.website.trim().length > 0) {
        return { id: randomUUID(), accepted: true };
      }

      const ipHash = hashClientIp(env.COOKIE_SECRET, meta.ipAddress);
      const formattedMessage = `[${input.name}] ${input.subject}\n\n${input.message}`;

      const [inserted] = await orm
        .insert(feedbackItems)
        .values({
          category: 'contact',
          status: 'open',
          message: formattedMessage,
          reporterEmail: input.email,
          ipHash,
        })
        .returning({ id: feedbackItems.id });

      const id = inserted?.id ?? randomUUID();

      void mailer.notifyFeedback({
        id,
        category: 'contact',
        message: formattedMessage,
        reporterEmail: input.email,
      });

      return { id, accepted: true };
    },
  };
}
