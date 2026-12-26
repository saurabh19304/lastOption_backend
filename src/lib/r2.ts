import { randomUUID } from 'node:crypto';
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

const DEFAULT_MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const PRESIGN_TTL_SECONDS = 60;

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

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

function assertR2Config(env: Env): {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicBaseUrl: string;
} {
  if (
    !env.R2_ACCOUNT_ID ||
    !env.R2_ACCESS_KEY_ID ||
    !env.R2_SECRET_ACCESS_KEY ||
    !env.R2_BUCKET_NAME ||
    !env.R2_PUBLIC_BASE_URL
  ) {
    throw new AppError(503, 'R2_NOT_CONFIGURED', 'Cloudflare R2 storage is not configured');
  }
  return {
    accountId: env.R2_ACCOUNT_ID,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    bucketName: env.R2_BUCKET_NAME,
    publicBaseUrl: env.R2_PUBLIC_BASE_URL.replace(/\/+$/, ''),
  };
}

export function createR2Client(env: Env, maxUploadBytes = DEFAULT_MAX_UPLOAD_BYTES): R2Client {
  let s3Client: S3Client | null = null;
  const allowedMimes = new Set(env.ALLOWED_UPLOAD_MIMES.map((m) => m.toLowerCase()));

  function getClientAndConfig() {
    const config = assertR2Config(env);
    if (!s3Client) {
      s3Client = new S3Client({
        region: 'auto',
        endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      });
    }
    return { client: s3Client, config };
  }

  return {
    async createPresignedUpload({ purpose, mimeType, sizeBytes, subjectSlug }) {
      const normalizedMime = mimeType.trim().toLowerCase();
      if (normalizedMime === 'image/svg+xml' || !allowedMimes.has(normalizedMime)) {
        throw new BadRequestError(`MIME type '${normalizedMime}' is not allowed`);
      }

      const ext = MIME_TO_EXT[normalizedMime];
      if (!ext) {
        throw new BadRequestError(`Unsupported MIME type '${normalizedMime}'`);
      }

      if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxUploadBytes) {
        throw new BadRequestError(`File size must be between 1 and ${maxUploadBytes} bytes`);
      }

      const { client, config } = getClientAndConfig();
      const safeSegment = sanitizeSlugSegment(subjectSlug);
      const storageKey = `rgpv/${purpose}/${safeSegment}/${randomUUID()}.${ext}`;

      const command = new PutObjectCommand({
        Bucket: config.bucketName,
        Key: storageKey,
        ContentType: normalizedMime,
        ContentLength: sizeBytes,
      });

      const uploadUrl = await getSignedUrl(client, command, { expiresIn: PRESIGN_TTL_SECONDS });
      const publicUrl = `${config.publicBaseUrl}/${storageKey}`;

      return {
        storageKey,
        publicUrl,
        uploadUrl,
        expiresInSeconds: PRESIGN_TTL_SECONDS,
      };
    },

    async deleteObject(storageKey) {
      const { client, config } = getClientAndConfig();
      const command = new DeleteObjectCommand({
        Bucket: config.bucketName,
        Key: storageKey,
      });
      await client.send(command);
    },
  };
}
