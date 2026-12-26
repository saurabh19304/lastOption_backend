import type { FastifyInstance } from 'fastify';
import { AppError } from '@/lib/errors';
import {
  cgpaPresetsQuerySchema,
  cgpaPresetsResponseSchema,
  timetableQuerySchema,
  timetableResponseSchema,
} from './utilities.schema';

const PUBLIC_CACHE_CONTROL = 'public, max-age=60, stale-while-revalidate=300';

export async function utilitiesRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/cgpa-presets',
    {
      schema: {
        tags: ['Utilities'],
        summary: 'Get RGPV grading rules and published subject credit presets for a semester',
        querystring: cgpaPresetsQuerySchema,
        response: {
          200: cgpaPresetsResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.utilitiesService) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Utilities service unavailable');
      }
      const query = cgpaPresetsQuerySchema.parse(req.query);
      const data = await app.utilitiesService.getCgpaPresets(query);
      return reply.header('Cache-Control', PUBLIC_CACHE_CONTROL).code(200).send(data);
    },
  );

  app.get(
    '/timetable',
    {
      schema: {
        tags: ['Utilities'],
        summary: 'Get active exam timetable entries ordered chronologically',
        querystring: timetableQuerySchema,
        response: {
          200: timetableResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.utilitiesService) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Utilities service unavailable');
      }
      const query = timetableQuerySchema.parse(req.query);
      const data = await app.utilitiesService.getTimetable(query);
      return reply.header('Cache-Control', PUBLIC_CACHE_CONTROL).code(200).send(data);
    },
  );
}
