import path from 'node:path';
import { BadRequestError } from '@/lib/errors';

let configuredUploadsDir = path.resolve(process.cwd(), 'uploads');

export function getUploadsDir(): string {
  return configuredUploadsDir;
}

export function setUploadsDir(dir: string): void {
  configuredUploadsDir = path.resolve(dir);
}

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
  const resolved = path.resolve(configuredUploadsDir, normalizedKey);
  if (!resolved.startsWith(`${configuredUploadsDir}${path.sep}`)) {
    throw new BadRequestError('Invalid storage key');
  }
  return resolved;
}
