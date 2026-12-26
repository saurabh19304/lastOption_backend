import type { FastifyRequest, preHandlerHookHandler } from 'fastify';
import { ForbiddenError, UnauthorizedError } from '@/lib/errors';
import { ADMIN_SESSION_COOKIE } from './auth.constants';
import type { AdminRole } from './auth.schema';

export const requireAdmin: preHandlerHookHandler = async (req: FastifyRequest) => {
  const rawToken = req.cookies[ADMIN_SESSION_COOKIE];
  if (!rawToken) {
    throw new UnauthorizedError('Authentication required');
  }
  const authService = req.server.authService;
  if (!authService) {
    throw new UnauthorizedError('Authentication service unavailable');
  }

  const resolved = await authService.resolveAdminSession(rawToken);
  if (!resolved) {
    throw new UnauthorizedError('Authentication required');
  }

  req.adminUser = resolved.user;
  req.adminSessionId = resolved.sessionId;
};

export function requireRole(...allowedRoles: AdminRole[]): preHandlerHookHandler {
  const roleSet = new Set<AdminRole>(allowedRoles);
  return async (req: FastifyRequest) => {
    if (!req.adminUser || !roleSet.has(req.adminUser.role)) {
      throw new ForbiddenError('Insufficient permissions');
    }
  };
}
