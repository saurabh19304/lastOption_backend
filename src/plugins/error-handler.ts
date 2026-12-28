import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { AppError, formatErrorEnvelope } from '@/lib/errors';

function isRateLimitError(err: FastifyError): boolean {
  return err.statusCode === 429;
}

export function registerErrorHandler(app: FastifyInstance): void {
  app.setNotFoundHandler((req: FastifyRequest, reply: FastifyReply) => {
    void reply
      .code(404)
      .send(formatErrorEnvelope('NOT_FOUND', `Route ${req.method} ${req.url} not found`, req.id));
  });

  app.setErrorHandler((err: FastifyError | Error, req: FastifyRequest, reply: FastifyReply) => {
    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        req.log.error({ err }, 'Application error');
      }
      void reply
        .code(err.statusCode)
        .send(formatErrorEnvelope(err.code, err.message, req.id, err.details));
      return;
    }

    if (hasZodFastifySchemaValidationErrors(err)) {
      const issues = err.validation.map((issue) => ({
        path: issue.instancePath,
        message: issue.message,
        keyword: issue.keyword,
      }));
      void reply
        .code(400)
        .send(formatErrorEnvelope('VALIDATION_ERROR', 'Invalid request payload', req.id, issues));
      return;
    }

    const fastifyErr = err as FastifyError;
    if (isRateLimitError(fastifyErr)) {
      void reply
        .code(429)
        .send(
          formatErrorEnvelope('RATE_LIMITED', fastifyErr.message || 'Too many requests', req.id),
        );
      return;
    }

    const statusCode =
      typeof fastifyErr.statusCode === 'number' && fastifyErr.statusCode >= 400
        ? fastifyErr.statusCode
        : 500;

    if (statusCode < 500) {
      void reply
        .code(statusCode)
        .send(
          formatErrorEnvelope(
            typeof fastifyErr.code === 'string' ? fastifyErr.code : 'BAD_REQUEST',
            fastifyErr.message || 'Request failed',
            req.id,
          ),
        );
      return;
    }

    req.log.error({ err }, 'Unhandled server error');
    const message =
      app.env.NODE_ENV === 'production'
        ? 'An unexpected error occurred'
        : err.message || 'Internal server error';

    void reply.code(500).send(formatErrorEnvelope('INTERNAL_ERROR', message, req.id));
  });
}
