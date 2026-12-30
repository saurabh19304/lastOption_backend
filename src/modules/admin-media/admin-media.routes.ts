import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AppError, UnauthorizedError } from '@/lib/errors';
import type { AdminMutationContext } from '@/modules/admin-content/admin-content.service';
import { requireAdmin, requirePermission } from '@/modules/auth/auth.guard';
import {
  listMediaQuerySchema,
  mediaAssetIdParamsSchema,
  presignMediaBodySchema,
  updateMediaStatusBodySchema,
} from './admin-media.schema';

function getCtx(req: FastifyRequest): AdminMutationContext {
  if (!req.adminUser) {
    throw new UnauthorizedError('Authentication required');
  }
  return { actorId: req.adminUser.id, ipAddress: req.ip ?? null };
}

export async function adminMediaRoutes(app: FastifyInstance): Promise<void> {
  function requireService() {
    if (!app.adminMediaService) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Admin media service unavailable');
    }
    return app.adminMediaService;
  }

  app.get(
    '/',
    {
      preValidation: [requireAdmin, requirePermission('media.read')],
      schema: { tags: ['Admin Media'], querystring: listMediaQuerySchema },
    },
    async (req, reply) => {
      const data = await requireService().listAssets(listMediaQuerySchema.parse(req.query));
      return reply.code(200).send(data);
    },
  );

  app.post(
    '/presign',
    {
      preValidation: [requireAdmin, requirePermission('media.upload')],
      schema: { tags: ['Admin Media'], body: presignMediaBodySchema },
    },
    async (req, reply) => {
      const data = await requireService().presignUpload(
        presignMediaBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(201).send(data);
    },
  );

  app.patch(
    '/:assetId/status',
    {
      preValidation: [requireAdmin, requirePermission('media.upload')],
      schema: {
        tags: ['Admin Media'],
        params: mediaAssetIdParamsSchema,
        body: updateMediaStatusBodySchema,
      },
    },
    async (req, reply) => {
      const { assetId } = mediaAssetIdParamsSchema.parse(req.params);
      const { status } = updateMediaStatusBodySchema.parse(req.body);
      const data = await requireService().updateStatus(assetId, status, getCtx(req));
      return reply.code(200).send(data);
    },
  );

  app.delete(
    '/:assetId',
    {
      preValidation: [requireAdmin, requirePermission('media.delete')],
      schema: { tags: ['Admin Media'], params: mediaAssetIdParamsSchema },
    },
    async (req, reply) => {
      const { assetId } = mediaAssetIdParamsSchema.parse(req.params);
      await requireService().deleteAsset(assetId, getCtx(req));
      return reply.code(200).send({ ok: true });
    },
  );
}
