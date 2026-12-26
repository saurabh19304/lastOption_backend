import type { Env } from '@/config/env';
import { signHmacSha256 } from '@/lib/crypto';

export interface RevalidateInput {
  tags?: string[];
  paths?: string[];
}

export interface RevalidateResult {
  sent: boolean;
  skipped?: boolean;
  statusCode?: number;
}

export interface Revalidator {
  revalidate: (input: RevalidateInput) => Promise<RevalidateResult>;
}

export interface MinimalLogger {
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

export function createRevalidator(
  env: Pick<Env, 'MAIN_SITE_REVALIDATE_URL' | 'MAIN_SITE_REVALIDATE_SECRET'>,
  logger: MinimalLogger,
): Revalidator {
  return {
    async revalidate({ tags = [], paths = [] }) {
      const url = env.MAIN_SITE_REVALIDATE_URL;
      if (!url) {
        return { sent: false, skipped: true };
      }

      const timestamp = Math.floor(Date.now() / 1000);
      const rawBody = JSON.stringify({ tags, paths, timestamp });
      const signature = signHmacSha256(env.MAIN_SITE_REVALIDATE_SECRET, `${timestamp}.${rawBody}`);

      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-lastoption-timestamp': String(timestamp),
            'x-lastoption-signature': signature,
          },
          body: rawBody,
          signal: AbortSignal.timeout(3_000),
        });

        if (!res.ok) {
          logger.warn(
            { statusCode: res.status, tags, paths },
            'Frontend ISR revalidation returned non-2xx status',
          );
          return { sent: false, statusCode: res.status };
        }

        return { sent: true, statusCode: res.status };
      } catch (err) {
        logger.warn({ err, tags, paths }, 'Frontend ISR revalidation request failed');
        return { sent: false };
      }
    },
  };
}
