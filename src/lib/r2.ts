import { randomUUID } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Env } from '@/config/env';
import { AppError, BadRequestError } from '@/lib/errors';

export type MediaPurpose = 'diagram' | 'pyq-scan' | 'pyq-pdf';

export interface PresignUploadInput {
  purpose: MediaPurpose;
  mimeType: string;
  sizeBytes: number;
  subjectSlug?: string;
}

export interface PresignUploadResult {
  storageKey: string;
  publicUrl: string;
  uploadUrl: string;
  expiresInSeconds: number;
}

export interface R2Client {
  createPresignedUpload: (input: PresignUploadInput) => Promise<PresignUploadResult>;
  deleteObject: (storageKey: string) => Promise<void>;
}

export const LOCAL_UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DEFAULT_MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const PRESIGN_TTL_SECONDS = 60;

export const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

export function resolveSafeUploadPath(storageKey: string): string {
  const normalizedKey = storageKey.replaceAll('\\', '/').replace(/^\/+/, '');
  if (!normalizedKey || normalizedKey.includes('..')) {
    throw new BadRequestError('Invalid storage key');
  }
  const resolved = path.resolve(LOCAL_UPLOADS_DIR, normalizedKey);
  if (!resolved.startsWith(`${LOCAL_UPLOADS_DIR}${path.sep}`)) {
    throw new BadRequestError('Invalid storage key');
  }
  return resolved;
}

function sanitizeSlugSegment(raw?: string): string {
  if (!raw) {
    return 'general';
  }
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9-]/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 64) : 'general';
}

function hasR2Config(env: Env): env is Env & {
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  R2_BUCKET_NAME: string;
  R2_PUBLIC_BASE_URL: string;
} {
  return Boolean(
    env.R2_ACCOUNT_ID &&
      env.R2_ACCESS_KEY_ID &&
      env.R2_SECRET_ACCESS_KEY &&
      env.R2_BUCKET_NAME &&
      env.R2_PUBLIC_BASE_URL,
  );
}

export function createR2Client(env: Env, maxUploadBytes = DEFAULT_MAX_UPLOAD_BYTES): R2Client {
  let s3Client: S3Client | null = null;
  const allowedMimes = new Set(env.ALLOWED_UPLOAD_MIMES.map((m) => m.toLowerCase()));

  function validateUpload(input: PresignUploadInput): {
    normalizedMime: string;
    ext: string;
    storageKey: string;
  } {
    const normalizedMime = input.mimeType.trim().toLowerCase();
    if (normalizedMime === 'image/svg+xml' || !allowedMimes.has(normalizedMime)) {
      throw new BadRequestError(`MIME type '${normalizedMime}' is not allowed`);
    }

    const ext = MIME_TO_EXT[normalizedMime];
    if (!ext) {
      throw new BadRequestError(`Unsupported MIME type '${normalizedMime}'`);
    }

    if (
      !Number.isFinite(input.sizeBytes) ||
      input.sizeBytes <= 0 ||
      input.sizeBytes > maxUploadBytes
    ) {
      throw new BadRequestError(`File size must be between 1 and ${maxUploadBytes} bytes`);
    }

    const safeSegment = sanitizeSlugSegment(input.subjectSlug);
    const storageKey = `rgpv/${input.purpose}/${safeSegment}/${randomUUID()}.${ext}`;
    return { normalizedMime, ext, storageKey };
  }

  return {
    async createPresignedUpload(input) {
      const { normalizedMime, storageKey } = validateUpload(input);

      // Use Cloudflare R2 whenever configured; otherwise fall back to local disk uploads/.
      if (hasR2Config(env)) {
        if (!s3Client) {
          s3Client = new S3Client({
            region: 'auto',
            endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
            credentials: {
              accessKeyId: env.R2_ACCESS_KEY_ID,
              secretAccessKey: env.R2_SECRET_ACCESS_KEY,
            },
          });
        }
        const command = new PutObjectCommand({
          Bucket: env.R2_BUCKET_NAME,
          Key: storageKey,
          ContentType: normalizedMime,
          ContentLength: input.sizeBytes,
        });
        const uploadUrl = await getSignedUrl(s3Client, command, {
          expiresIn: PRESIGN_TTL_SECONDS,
        });
        const publicBaseUrl = env.R2_PUBLIC_BASE_URL.replace(/\/+$/, '');
        return {
          storageKey,
          publicUrl: `${publicBaseUrl}/${storageKey}`,
          uploadUrl,
          expiresInSeconds: PRESIGN_TTL_SECONDS,
        };
      }

      if (env.NODE_ENV === 'production') {
        throw new AppError(503, 'R2_NOT_CONFIGURED', 'Cloudflare R2 storage is not configured');
      }

      await mkdir(LOCAL_UPLOADS_DIR, { recursive: true });
      const uploadUrl = `/api/v1/admin/media/local?key=${encodeURIComponent(storageKey)}`;
      const publicUrl = `http://localhost:${env.PORT}/v1/uploads/${storageKey}`;
      return {
        storageKey,
        publicUrl,
        uploadUrl,
        expiresInSeconds: PRESIGN_TTL_SECONDS,
      };
    },

    async deleteObject(storageKey) {
      if (hasR2Config(env)) {
        if (!s3Client) {
          s3Client = new S3Client({
            region: 'auto',
            endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
            credentials: {
              accessKeyId: env.R2_ACCESS_KEY_ID,
              secretAccessKey: env.R2_SECRET_ACCESS_KEY,
            },
          });
        }
        await s3Client.send(
          new DeleteObjectCommand({
            Bucket: env.R2_BUCKET_NAME,
            Key: storageKey,
          }),
        );
        return;
      }

      const filePath = resolveSafeUploadPath(storageKey);
      await rm(filePath, { force: true });
    },
  };
}
