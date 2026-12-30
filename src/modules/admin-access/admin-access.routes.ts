import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AppError, UnauthorizedError } from '@/lib/errors';
import { requireAdmin, requirePermission } from '@/modules/auth/auth.guard';
import {
  accessUserIdParamsSchema,
  createAccessUserBodySchema,
  resetAccessPasswordBodySchema,
  updateAccessUserBodySchema,
} from './admin-access.schema';
import type { AccessMutationContext } from './admin-access.service';

function getCtx(req: FastifyRequest): AccessMutationContext {
  if (!req.adminUser) {
    throw new UnauthorizedError('Authentication required');
  }
  return {
    actorId: req.adminUser.id,
    actorRole: req.adminUser.role,
    ipAddress: req.ip ?? null,
  };
}

export async function adminAccessRoutes(app: FastifyInstance): Promise<void> {
  const stealthGuard = [
    requireAdmin,
    requirePermission('access.manage', { stealthNotFound: true }),
  ];

  function requireService() {
    if (!app.adminAccessService) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Admin access service unavailable');
    }
    return app.adminAccessService;
  }

  app.get(
    '/catalog',
    { preValidation: stealthGuard, schema: { tags: ['Admin Access'] } },
    async (_req, reply) => {
      return reply.code(200).send(requireService().getCatalog());
    },
  );

  app.get(
    '/users',
    { preValidation: stealthGuard, schema: { tags: ['Admin Access'] } },
    async (_req, reply) => {
      const data = await requireService().listUsers();
      return reply.code(200).send(data);
    },
  );

  app.post(
    '/users',
    {
      preValidation: stealthGuard,
      schema: { tags: ['Admin Access'], body: createAccessUserBodySchema },
    },
    async (req, reply) => {
      const body = createAccessUserBodySchema.parse(req.body);
      const data = await requireService().createUser(body, getCtx(req));
      return reply.code(201).send(data);
    },
  );

  app.patch(
    '/users/:userId',
    {
      preValidation: stealthGuard,
      schema: {
        tags: ['Admin Access'],
        params: accessUserIdParamsSchema,
        body: updateAccessUserBodySchema,
      },
    },
    async (req, reply) => {
      const { userId } = accessUserIdParamsSchema.parse(req.params);
      const body = updateAccessUserBodySchema.parse(req.body);
      const data = await requireService().updateUser(userId, body, getCtx(req));
      return reply.code(200).send(data);
    },
  );

  app.post(
    '/users/:userId/reset-password',
    {
      preValidation: stealthGuard,
      schema: {
        tags: ['Admin Access'],
        params: accessUserIdParamsSchema,
        body: resetAccessPasswordBodySchema,
      },
    },
    async (req, reply) => {
      const { userId } = accessUserIdParamsSchema.parse(req.params);
      const body = resetAccessPasswordBodySchema.parse(req.body ?? {});
      const data = await requireService().resetPassword(userId, body.password, getCtx(req));
      return reply.code(200).send(data);
    },
  );

  app.delete(
    '/users/:userId',
    {
      preValidation: stealthGuard,
      schema: { tags: ['Admin Access'], params: accessUserIdParamsSchema },
    },
    async (req, reply) => {
      const { userId } = accessUserIdParamsSchema.parse(req.params);
      await requireService().deleteUser(userId, getCtx(req));
      return reply.code(200).send({ ok: true });
    },
  );
}
