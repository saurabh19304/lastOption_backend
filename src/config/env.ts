import { z } from 'zod';

const optionalEmail = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined))
  .pipe(z.email().optional());

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined));

const corsOriginsSchema = z
  .string()
  .trim()
  .min(1, 'CORS_ORIGINS is required')
  .transform((raw) =>
    raw
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0),
  )
  .pipe(z.array(z.url()).min(1, 'CORS_ORIGINS must contain at least one valid origin URL'));

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().trim().min(1).default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.url({ message: 'DATABASE_URL must be a valid connection URL' }),
  REDIS_URL: z.url({ message: 'REDIS_URL must be a valid Redis URL' }),
  COOKIE_SECRET: z.string().min(32, 'COOKIE_SECRET must be at least 32 characters'),
  CORS_ORIGINS: corsOriginsSchema,
  INTERNAL_SSR_API_KEY: z.string().min(16, 'INTERNAL_SSR_API_KEY must be at least 16 characters'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),

  // Local uploads folder served publicly at /v1/uploads/* (shared with admin backend in dev).
  UPLOADS_DIR: optionalString,

  // Optional email alerts for public feedback/contact submissions
  RESEND_API_KEY: optionalString,
  CONTACT_INBOX_EMAIL: optionalEmail,
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join('.') : 'env';
        return `  - ${path}: ${issue.message}`;
      })
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return parsed.data;
}
