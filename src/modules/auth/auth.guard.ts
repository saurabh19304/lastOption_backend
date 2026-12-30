import type { FastifyRequest, preHandlerHookHandler } from 'fastify';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '@/lib/errors';
import { ADMIN_SESSION_COOKIE } from './auth.constants';
import type { AdminRole } from './auth.schema';
import type { AdminPermission } from './permissions';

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
    if (!req.adminUser) {
      throw new UnauthorizedError('Authentication required');
    }
    if (!roleSet.has(req.adminUser.role)) {
      throw new ForbiddenError('Insufficient permissions');
    }
  };
}

export function requirePermission(
  permission: AdminPermission,
  opts?: { stealthNotFound?: boolean },
): preHandlerHookHandler {
  return async (req: FastifyRequest) => {
    if (!req.adminUser) {
      throw new UnauthorizedError('Authentication required');
    }
    if (req.adminUser.role === 'founder' || req.adminUser.permissions.includes(permission)) {
      return;
    }
    if (opts?.stealthNotFound) {
      throw new NotFoundError('Resource not found');
    }
    throw new ForbiddenError('Insufficient permissions');
  };
}
