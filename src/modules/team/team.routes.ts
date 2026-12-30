import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AppError } from '@/lib/errors';
import { requireAdmin, requirePermission } from '@/modules/auth/auth.guard';
import {
  createTeamMemberBodySchema,
  reorderTeamBodySchema,
  teamIdParamsSchema,
  updateTeamMemberBodySchema,
} from './team.schema';

function getCtx(req: FastifyRequest) {
  if (!req.adminUser) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return {
    actorId: req.adminUser.id,
    ipAddress: req.ip ?? null,
  };
}

export async function teamPublicRoutes(app: FastifyInstance): Promise<void> {
  const requireService = () => {
    if (!app.teamService) {
      throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Team service is not initialized');
    }
    return app.teamService;
  };

  app.get('/', { schema: { tags: ['Public Team'] } }, async (_req, reply) => {
    const data = await requireService().listPublic();
    reply.header('Cache-Control', 'public, max-age=120, s-maxage=300');
    return reply.code(200).send(data);
  });
}

export async function teamAdminRoutes(app: FastifyInstance): Promise<void> {
  const requireService = () => {
    if (!app.teamService) {
      throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Team service is not initialized');
    }
    return app.teamService;
  };

  app.get(
    '/',
    {
      preValidation: [requireAdmin, requirePermission('roster.manage')],
      schema: { tags: ['Admin Team'] },
    },
    async (_req, reply) => {
      const data = await requireService().listAdmin();
      return reply.code(200).send(data);
    },
  );

  app.post(
    '/',
    {
      preValidation: [requireAdmin, requirePermission('roster.manage')],
      schema: { tags: ['Admin Team'], body: createTeamMemberBodySchema },
    },
    async (req, reply) => {
      const data = await requireService().createMember(
        createTeamMemberBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(201).send(data);
    },
  );

  app.put(
    '/reorder',
    {
      preValidation: [requireAdmin, requirePermission('roster.manage')],
      schema: { tags: ['Admin Team'], body: reorderTeamBodySchema },
    },
    async (req, reply) => {
      const { ids } = reorderTeamBodySchema.parse(req.body);
      const data = await requireService().reorderMembers(ids, getCtx(req));
      return reply.code(200).send(data);
    },
  );

  app.patch(
    '/:id',
    {
      preValidation: [requireAdmin, requirePermission('roster.manage')],
      schema: {
        tags: ['Admin Team'],
        params: teamIdParamsSchema,
        body: updateTeamMemberBodySchema,
      },
    },
    async (req, reply) => {
      const { id } = teamIdParamsSchema.parse(req.params);
      const data = await requireService().updateMember(
        id,
        updateTeamMemberBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(200).send(data);
    },
  );

  app.delete(
    '/:id',
    {
      preValidation: [requireAdmin, requirePermission('roster.manage')],
      schema: { tags: ['Admin Team'], params: teamIdParamsSchema },
    },
    async (req, reply) => {
      const { id } = teamIdParamsSchema.parse(req.params);
      await requireService().deleteMember(id, getCtx(req));
      return reply.code(200).send({ ok: true });
    },
  );
}
