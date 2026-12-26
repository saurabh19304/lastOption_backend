import { z } from 'zod';

const DEFAULT_ALLOWED_UPLOAD_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
] as const;

const FORBIDDEN_UPLOAD_MIMES = new Set(['image/svg+xml']);

const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined))
  .pipe(z.url().optional());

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

const allowedMimesSchema = z
  .string()
  .optional()
  .transform((raw) => {
    const source = raw && raw.trim().length > 0 ? raw : DEFAULT_ALLOWED_UPLOAD_MIMES.join(',');
    return source
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry.length > 0);
  })
  .refine((mimes) => mimes.length > 0, {
    message: 'ALLOWED_UPLOAD_MIMES must contain at least one MIME type',
  })
  .refine((mimes) => mimes.every((mime) => !FORBIDDEN_UPLOAD_MIMES.has(mime)), {
    message: 'ALLOWED_UPLOAD_MIMES must not include image/svg+xml',
  });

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
  MAIN_SITE_REVALIDATE_SECRET: z
    .string()
    .min(16, 'MAIN_SITE_REVALIDATE_SECRET must be at least 16 characters'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),

  // Optional in development/test (validated only when non-empty)
  R2_ACCOUNT_ID: optionalString,
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  R2_BUCKET_NAME: optionalString,
  R2_PUBLIC_BASE_URL: optionalUrl,
  MAIN_SITE_REVALIDATE_URL: optionalUrl,
  RESEND_API_KEY: optionalString,
  CONTACT_INBOX_EMAIL: optionalEmail,
  ALLOWED_UPLOAD_MIMES: allowedMimesSchema,
  ADMIN_SEED_EMAIL: optionalEmail,
  ADMIN_SEED_PASSWORD: optionalString,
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
