import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AppError, UnauthorizedError } from '@/lib/errors';
import type { AdminMutationContext } from '@/modules/admin-content/admin-content.service';
import { requireAdmin, requirePermission } from '@/modules/auth/auth.guard';
import { auditLogsQuerySchema, manualRevalidateBodySchema } from './admin-ops.schema';

function getCtx(req: FastifyRequest): AdminMutationContext {
  if (!req.adminUser) {
    throw new UnauthorizedError('Authentication required');
  }
  return { actorId: req.adminUser.id, ipAddress: req.ip ?? null };
}

export async function adminOpsRoutes(app: FastifyInstance): Promise<void> {
  function requireService() {
    if (!app.adminOpsService) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Admin ops service unavailable');
    }
    return app.adminOpsService;
  }

  app.get(
    '/overview',
    {
      preValidation: [requireAdmin, requirePermission('overview.view')],
      schema: { tags: ['Admin Ops'] },
    },
    async (_req, reply) => {
      const data = await requireService().getOverview();
      return reply.code(200).send(data);
    },
  );

  app.get(
    '/audit-logs',
    {
      preValidation: [requireAdmin, requirePermission('ops.audit', { stealthNotFound: true })],
      schema: { tags: ['Admin Ops'], querystring: auditLogsQuerySchema },
    },
    async (req, reply) => {
      const data = await requireService().listAuditLogs(auditLogsQuerySchema.parse(req.query));
      return reply.code(200).send(data);
    },
  );

  app.post(
    '/revalidate',
    {
      preValidation: [requireAdmin, requirePermission('ops.revalidate', { stealthNotFound: true })],
      schema: { tags: ['Admin Ops'], body: manualRevalidateBodySchema },
    },
    async (req, reply) => {
      const body = manualRevalidateBodySchema.parse(req.body);
      const data = await requireService().triggerRevalidate(body, getCtx(req));
      return reply.code(200).send(data);
    },
  );
}
