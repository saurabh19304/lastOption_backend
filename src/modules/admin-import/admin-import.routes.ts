import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AppError, UnauthorizedError } from '@/lib/errors';
import type { AdminMutationContext } from '@/modules/admin-content/admin-content.service';
import { requireAdmin, requirePermission } from '@/modules/auth/auth.guard';
import { importSubjectBodySchema, importSubjectQuerySchema } from './admin-import.schema';

function getCtx(req: FastifyRequest): AdminMutationContext {
  if (!req.adminUser) {
    throw new UnauthorizedError('Authentication required');
  }
  return { actorId: req.adminUser.id, ipAddress: req.ip ?? null };
}

export async function adminImportRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/subject',
    {
      bodyLimit: 5_242_880,
      preValidation: [requireAdmin, requirePermission('import.run')],
      schema: {
        tags: ['Admin Import'],
        querystring: importSubjectQuerySchema,
        body: importSubjectBodySchema,
      },
    },
    async (req, reply) => {
      if (!app.adminImportService) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Admin import service unavailable');
      }
      const { dryRun } = importSubjectQuerySchema.parse(req.query);
      const body = importSubjectBodySchema.parse(req.body);
      const data = await app.adminImportService.importSubject(body, dryRun, getCtx(req));
      return reply.code(200).send(data);
    },
  );
}
