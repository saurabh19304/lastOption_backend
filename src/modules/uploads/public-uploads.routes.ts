import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { NotFoundError } from '@/lib/errors';
import { EXT_TO_MIME, resolveSafeUploadPath } from '@/lib/uploads';

export async function publicUploadsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/*', async (req, reply) => {
    const rawKey = (req.params as { '*': string })['*'];
    if (!rawKey) {
      throw new NotFoundError('File not found');
    }

    const filePath = resolveSafeUploadPath(rawKey);
    const ext = path.extname(filePath).slice(1).toLowerCase();
    const mimeType = EXT_TO_MIME[ext];
    if (!mimeType) {
      throw new NotFoundError('File not found');
    }

    try {
      const content = await readFile(filePath);
      return reply
        .header('Content-Type', mimeType)
        .header('X-Content-Type-Options', 'nosniff')
        .header('Cache-Control', 'public, max-age=86400')
        .code(200)
        .send(content);
    } catch {
      throw new NotFoundError('File not found');
    }
  });
}
