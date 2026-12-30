import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AppError, UnauthorizedError } from '@/lib/errors';
import type { AdminMutationContext } from '@/modules/admin-content/admin-content.service';
import { requireAdmin, requirePermission } from '@/modules/auth/auth.guard';
import {
  feedbackIdParamsSchema,
  listAdminFeedbackQuerySchema,
  updateAdminFeedbackBodySchema,
} from './admin-feedback.schema';

function getCtx(req: FastifyRequest): AdminMutationContext {
  if (!req.adminUser) {
    throw new UnauthorizedError('Authentication required');
  }
  return { actorId: req.adminUser.id, ipAddress: req.ip ?? null };
}

export async function adminFeedbackRoutes(app: FastifyInstance): Promise<void> {
  function requireService() {
    if (!app.adminFeedbackService) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Admin feedback service unavailable');
    }
    return app.adminFeedbackService;
  }

  app.get(
    '/',
    {
      preValidation: [requireAdmin, requirePermission('feedback.read')],
      schema: { tags: ['Admin Feedback'], querystring: listAdminFeedbackQuerySchema },
    },
    async (req, reply) => {
      const data = await requireService().listFeedback(
        listAdminFeedbackQuerySchema.parse(req.query),
      );
      return reply.code(200).send(data);
    },
  );

  app.patch(
    '/:id',
    {
      preValidation: [requireAdmin, requirePermission('feedback.manage')],
      schema: {
        tags: ['Admin Feedback'],
        params: feedbackIdParamsSchema,
        body: updateAdminFeedbackBodySchema,
      },
    },
    async (req, reply) => {
      const { id } = feedbackIdParamsSchema.parse(req.params);
      const body = updateAdminFeedbackBodySchema.parse(req.body);
      const data = await requireService().updateFeedback(id, body, getCtx(req));
      return reply.code(200).send(data);
    },
  );

  app.delete(
    '/:id',
    {
      preValidation: [requireAdmin, requirePermission('feedback.delete')],
      schema: { tags: ['Admin Feedback'], params: feedbackIdParamsSchema },
    },
    async (req, reply) => {
      const { id } = feedbackIdParamsSchema.parse(req.params);
      await requireService().deleteFeedback(id, getCtx(req));
      return reply.code(200).send({ ok: true });
    },
  );
}
