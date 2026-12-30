import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { BadRequestError, NotFoundError } from '@/lib/errors';
import { EXT_TO_MIME, resolveSafeUploadPath } from '@/lib/r2';
import { requireAdmin, requirePermission } from '@/modules/auth/auth.guard';

const MAX_LOCAL_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_LOCAL_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'] as const;

const localUploadQuerySchema = z.object({
  key: z.string().trim().min(1).max(300),
});

export async function localMediaUploadRoutes(app: FastifyInstance): Promise<void> {
  app.addContentTypeParser(
    [...ALLOWED_LOCAL_MIMES],
    { parseAs: 'buffer', bodyLimit: MAX_LOCAL_UPLOAD_BYTES },
    (_req, body, done) => {
      done(null, body);
    },
  );

  app.put(
    '/local',
    {
      bodyLimit: MAX_LOCAL_UPLOAD_BYTES,
      preValidation: [requireAdmin, requirePermission('media.upload')],
      schema: {
        tags: ['Admin Media'],
        summary: 'Local dev fallback upload target (used when R2 env vars are unset)',
        querystring: localUploadQuerySchema,
      },
    },
    async (req, reply) => {
      const { key } = localUploadQuerySchema.parse(req.query);
      const buffer = req.body;
      if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new BadRequestError('Empty upload body');
      }

      const ext = path.extname(key).slice(1).toLowerCase();
      if (!EXT_TO_MIME[ext]) {
        throw new BadRequestError(`Unsupported file extension '.${ext}'`);
      }

      const targetPath = resolveSafeUploadPath(key);
      await mkdir(path.dirname(targetPath), { recursive: true });
      await writeFile(targetPath, buffer);

      return reply.code(200).send({ ok: true, storageKey: key, sizeBytes: buffer.length });
    },
  );
}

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
