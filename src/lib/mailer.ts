import { Resend } from 'resend';
import type { Env } from '@/config/env';

export interface FeedbackAlertInput {
  id: string;
  category: string;
  subjectCode?: string | null;
  message: string;
  reporterEmail?: string | null;
  pageUrl?: string | null;
}

export interface MailerResult {
  sent: boolean;
  skipped?: boolean;
}

export interface Mailer {
  notifyFeedback: (input: FeedbackAlertInput) => Promise<MailerResult>;
}

export interface MinimalMailerLogger {
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

const DEFAULT_FROM_EMAIL = 'LastOption <onboarding@resend.dev>';

export function createMailer(
  env: Pick<Env, 'RESEND_API_KEY' | 'CONTACT_INBOX_EMAIL'>,
  logger: MinimalMailerLogger,
): Mailer {
  if (!env.RESEND_API_KEY || !env.CONTACT_INBOX_EMAIL) {
    return {
      async notifyFeedback() {
        return { sent: false, skipped: true };
      },
    };
  }

  const resend = new Resend(env.RESEND_API_KEY);
  const inboxEmail = env.CONTACT_INBOX_EMAIL;

  return {
    async notifyFeedback(input) {
      const subjectParts = ['[LastOption]', input.category];
      if (input.subjectCode) {
        subjectParts.push(input.subjectCode);
      }

      const lines = [
        `Feedback ID: ${input.id}`,
        `Category: ${input.category}`,
        input.subjectCode ? `Subject: ${input.subjectCode}` : null,
        input.reporterEmail ? `Reporter Email: ${input.reporterEmail}` : null,
        input.pageUrl ? `Page URL: ${input.pageUrl}` : null,
        '',
        input.message,
      ].filter((line): line is string => line !== null);

      try {
        const result = await resend.emails.send({
          from: DEFAULT_FROM_EMAIL,
          to: inboxEmail,
          subject: subjectParts.join(' '),
          text: lines.join('\n'),
        });

        if (result.error) {
          logger.warn(
            { err: result.error, feedbackId: input.id },
            'Resend feedback notification returned an error',
          );
          return { sent: false };
        }

        return { sent: true };
      } catch (err) {
        logger.warn({ err, feedbackId: input.id }, 'Resend feedback notification failed');
        return { sent: false };
      }
    },
  };
}
