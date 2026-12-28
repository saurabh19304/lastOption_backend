import type { FastifyInstance } from 'fastify';
import { AppError } from '@/lib/errors';
import {
  feedbackAcceptedResponseSchema,
  submitContactBodySchema,
  submitFeedbackBodySchema,
} from './feedback.schema';

export async function feedbackRoutes(app: FastifyInstance): Promise<void> {
  function requireService() {
    if (!app.feedbackService) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Feedback service unavailable');
    }
    return app.feedbackService;
  }

  app.post(
    '/feedback',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 hour',
        },
      },
      schema: {
        tags: ['Public Feedback'],
        summary: 'Submit typo report, missing PYQ request, bug, or feature suggestion',
        body: submitFeedbackBodySchema,
        response: {
          201: feedbackAcceptedResponseSchema,
        },
      },
    },
    async (req, reply) => {
      const body = submitFeedbackBodySchema.parse(req.body);
      const result = await requireService().submitFeedback(body, { ipAddress: req.ip ?? null });
      return reply.code(201).send(result);
    },
  );

  app.post(
    '/contact',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '1 hour',
        },
      },
      schema: {
        tags: ['Public Feedback'],
        summary: 'Submit a general contact inquiry',
        body: submitContactBodySchema,
        response: {
          201: feedbackAcceptedResponseSchema,
        },
      },
    },
    async (req, reply) => {
      const body = submitContactBodySchema.parse(req.body);
      const result = await requireService().submitContact(body, { ipAddress: req.ip ?? null });
      return reply.code(201).send(result);
    },
  );
}
