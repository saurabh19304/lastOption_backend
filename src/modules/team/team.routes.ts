import type { FastifyInstance } from 'fastify';
import { AppError } from '@/lib/errors';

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
