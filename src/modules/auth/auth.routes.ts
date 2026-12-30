import type { FastifyInstance, FastifyReply } from 'fastify';
import { UnauthorizedError } from '@/lib/errors';
import { ADMIN_SESSION_COOKIE, SESSION_TTL_SECONDS } from './auth.constants';
import { requireAdmin } from './auth.guard';
import {
  changeOwnPasswordBodySchema,
  loginBodySchema,
  loginResponseSchema,
  meResponseSchema,
  okResponseSchema,
  revokeSessionParamsSchema,
  sessionsResponseSchema,
  updateOwnProfileBodySchema,
} from './auth.schema';

function clearSessionCookie(reply: FastifyReply, isProduction: boolean): void {
  reply.clearCookie(ADMIN_SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
  });
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const isProduction = app.env.NODE_ENV === 'production';

  app.post(
    '/login',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
      schema: {
        tags: ['Auth'],
        summary: 'Authenticate admin user and issue opaque session cookie',
        body: loginBodySchema,
        response: {
          200: loginResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.authService) {
        throw new UnauthorizedError('Authentication service unavailable');
      }

      const body = loginBodySchema.parse(req.body);
      const userAgentHeader = req.headers['user-agent'];
      const userAgent = typeof userAgentHeader === 'string' ? userAgentHeader : null;

      const { rawToken, user } = await app.authService.loginAdmin({
        email: body.email,
        password: body.password,
        ipAddress: req.ip ?? null,
        userAgent,
      });

      reply.setCookie(ADMIN_SESSION_COOKIE, rawToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isProduction,
        path: '/',
        maxAge: SESSION_TTL_SECONDS,
      });

      return reply.code(200).send({ user });
    },
  );

  app.post(
    '/logout',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Revoke current admin session and clear cookie',
        response: {
          200: okResponseSchema,
        },
      },
    },
    async (req, reply) => {
      const rawToken = req.cookies[ADMIN_SESSION_COOKIE];
      if (app.authService) {
        await app.authService.logoutSession({ rawToken, ipAddress: req.ip ?? null });
      }
      clearSessionCookie(reply, isProduction);
      return reply.code(200).send({ ok: true as const });
    },
  );

  app.post(
    '/logout-all',
    {
      preHandler: [requireAdmin],
      schema: {
        tags: ['Auth'],
        summary: 'Revoke all active sessions for the current admin user',
        response: {
          200: okResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.authService || !req.adminUser) {
        throw new UnauthorizedError('Authentication required');
      }
      await app.authService.logoutAllSessions({
        userId: req.adminUser.id,
        ipAddress: req.ip ?? null,
      });
      clearSessionCookie(reply, isProduction);
      return reply.code(200).send({ ok: true as const });
    },
  );

  app.get(
    '/me',
    {
      preHandler: [requireAdmin],
      schema: {
        tags: ['Auth'],
        summary: 'Return the authenticated admin user',
        response: {
          200: meResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!req.adminUser) {
        throw new UnauthorizedError('Authentication required');
      }
      return reply.code(200).send({ user: req.adminUser });
    },
  );

  app.get(
    '/sessions',
    {
      preHandler: [requireAdmin],
      schema: {
        tags: ['Auth'],
        summary: 'List active sessions for the current admin user',
        response: {
          200: sessionsResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.authService || !req.adminUser || !req.adminSessionId) {
        throw new UnauthorizedError('Authentication required');
      }
      const sessions = await app.authService.listActiveSessions({
        userId: req.adminUser.id,
        currentSessionId: req.adminSessionId,
      });
      return reply.code(200).send({ sessions });
    },
  );

  app.delete(
    '/sessions/:sessionId',
    {
      preHandler: [requireAdmin],
      schema: {
        tags: ['Auth'],
        summary: 'Revoke a specific active session belonging to the current admin user',
        params: revokeSessionParamsSchema,
        response: {
          200: okResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.authService || !req.adminUser) {
        throw new UnauthorizedError('Authentication required');
      }
      const { sessionId } = revokeSessionParamsSchema.parse(req.params);
      await app.authService.revokeSessionById({
        userId: req.adminUser.id,
        sessionId,
        ipAddress: req.ip ?? null,
      });
      if (sessionId === req.adminSessionId) {
        clearSessionCookie(reply, isProduction);
      }
      return reply.code(200).send({ ok: true as const });
    },
  );

  app.patch(
    '/account/profile',
    {
      preValidation: [requireAdmin],
      schema: {
        tags: ['Auth'],
        summary: 'Update authenticated admin name or login email',
        body: updateOwnProfileBodySchema,
        response: {
          200: meResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.authService || !req.adminUser) {
        throw new UnauthorizedError('Authentication required');
      }
      const body = updateOwnProfileBodySchema.parse(req.body);
      const user = await app.authService.updateOwnProfile({
        userId: req.adminUser.id,
        name: body.name,
        email: body.email,
        currentPassword: body.currentPassword,
        ipAddress: req.ip ?? null,
      });
      return reply.code(200).send({ user });
    },
  );

  app.patch(
    '/account/password',
    {
      preValidation: [requireAdmin],
      schema: {
        tags: ['Auth'],
        summary: 'Change authenticated admin password and clear mustChangePassword',
        body: changeOwnPasswordBodySchema,
        response: {
          200: okResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.authService || !req.adminUser || !req.adminSessionId) {
        throw new UnauthorizedError('Authentication required');
      }
      const body = changeOwnPasswordBodySchema.parse(req.body);
      await app.authService.changeOwnPassword({
        userId: req.adminUser.id,
        currentSessionId: req.adminSessionId,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
        revokeOtherSessions: body.revokeOtherSessions,
        ipAddress: req.ip ?? null,
      });
      return reply.code(200).send({ ok: true as const });
    },
  );
}
