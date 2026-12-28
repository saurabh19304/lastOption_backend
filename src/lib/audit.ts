import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '@/db/schema';
import { auditLogs } from '@/db/schema';

export type DrizzleExecutor = Pick<PostgresJsDatabase<typeof schema>, 'insert'>;

export interface AuditLogInput {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  diffSummary?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function recordAuditLog(
  executor: DrizzleExecutor,
  input: AuditLogInput,
): Promise<void> {
  await executor.insert(auditLogs).values({
    actorId: input.actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    diffSummary: input.diffSummary,
    ipAddress: input.ipAddress ?? null,
  });
}
