import type { FastifyInstance } from 'fastify';
import { AppError } from '@/lib/errors';
import { listingsQuerySchema, listingsResponseSchema } from './listings.schema';

const PUBLIC_CACHE_CONTROL = 'public, max-age=60, stale-while-revalidate=300';

export async function listingsRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/',
    {
      schema: {
        tags: ['Listings'],
        summary: 'Get featured homepage and hub subject listings',
        querystring: listingsQuerySchema,
        response: {
          200: listingsResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.listingsService) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Listings service unavailable');
      }
      const { slot } = listingsQuerySchema.parse(req.query);
      const data = await app.listingsService.getListings(slot);
      return reply.header('Cache-Control', PUBLIC_CACHE_CONTROL).code(200).send(data);
    },
  );
}
