import { and, desc, eq, type SQL, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '@/db/schema';
import { feedbackItems, subjects } from '@/db/schema';
import { recordAuditLog } from '@/lib/audit';
import { NotFoundError } from '@/lib/errors';
import type { AdminMutationContext } from '@/modules/admin-content/admin-content.service';
import type { ListAdminFeedbackQuery, UpdateAdminFeedbackBody } from './admin-feedback.schema';

export interface AdminFeedbackServiceDeps {
  orm: PostgresJsDatabase<typeof schema>;
}

export interface AdminFeedbackService {
  listFeedback: (query: ListAdminFeedbackQuery) => Promise<Record<string, unknown>>;
  updateFeedback: (
    id: string,
    patch: UpdateAdminFeedbackBody,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  deleteFeedback: (id: string, ctx: AdminMutationContext) => Promise<void>;
}

export function createAdminFeedbackService(deps: AdminFeedbackServiceDeps): AdminFeedbackService {
  const { orm } = deps;

  return {
    async listFeedback(query) {
      const conditions: SQL[] = [];
      if (query.status) {
        conditions.push(eq(feedbackItems.status, query.status));
      }
      if (query.category) {
        conditions.push(eq(feedbackItems.category, query.category));
      }
      if (query.subjectCode) {
        conditions.push(eq(feedbackItems.subjectCode, query.subjectCode));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const offset = (query.page - 1) * query.limit;

      const [rows, totalRows, statusCounts] = await Promise.all([
        orm
          .select({
            id: feedbackItems.id,
            category: feedbackItems.category,
            status: feedbackItems.status,
            subjectId: feedbackItems.subjectId,
            subjectCode: feedbackItems.subjectCode,
            branchSlug: feedbackItems.branchSlug,
            semester: feedbackItems.semester,
            message: feedbackItems.message,
            reporterEmail: feedbackItems.reporterEmail,
            pageUrl: feedbackItems.pageUrl,
            adminNote: feedbackItems.adminNote,
            resolvedBy: feedbackItems.resolvedBy,
            resolvedAt: feedbackItems.resolvedAt,
            createdAt: feedbackItems.createdAt,
            linkedSlug: subjects.slug,
            linkedCode: subjects.code,
            linkedTitle: subjects.title,
          })
          .from(feedbackItems)
          .leftJoin(subjects, eq(feedbackItems.subjectId, subjects.id))
          .where(whereClause)
          .orderBy(desc(feedbackItems.createdAt))
          .limit(query.limit)
          .offset(offset),
        orm.select({ count: sql<number>`count(*)::int` }).from(feedbackItems).where(whereClause),
        orm
          .select({
            status: feedbackItems.status,
            count: sql<number>`count(*)::int`,
          })
          .from(feedbackItems)
          .groupBy(feedbackItems.status),
      ]);

      const countMap = new Map(statusCounts.map((r) => [r.status, r.count]));
      const total = totalRows[0]?.count ?? 0;

      return {
        items: rows.map((row) => ({
          id: row.id,
          category: row.category,
          status: row.status,
          subjectCode: row.subjectCode,
          branchSlug: row.branchSlug,
          semester: row.semester,
          message: row.message,
          reporterEmail: row.reporterEmail,
          pageUrl: row.pageUrl,
          adminNote: row.adminNote,
          resolvedBy: row.resolvedBy,
          resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
          createdAt: row.createdAt.toISOString(),
          subject:
            row.linkedSlug && row.linkedCode && row.linkedTitle
              ? { slug: row.linkedSlug, code: row.linkedCode, title: row.linkedTitle }
              : null,
        })),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        },
        counts: {
          open: countMap.get('open') ?? 0,
          resolved: countMap.get('resolved') ?? 0,
          dismissed: countMap.get('dismissed') ?? 0,
        },
      };
    },

    async updateFeedback(id, patch, ctx) {
      const updated = await orm.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(feedbackItems)
          .where(eq(feedbackItems.id, id))
          .limit(1);

        if (!existing) {
          throw new NotFoundError('Feedback item not found');
        }

        const nextStatus = patch.status ?? existing.status;
        const now = new Date();
        let resolvedBy = existing.resolvedBy;
        let resolvedAt = existing.resolvedAt;

        if (patch.status === 'resolved' || patch.status === 'dismissed') {
          resolvedBy = ctx.actorId;
          resolvedAt = now;
        } else if (patch.status === 'open') {
          resolvedBy = null;
          resolvedAt = null;
        }

        const [row] = await tx
          .update(feedbackItems)
          .set({
            status: nextStatus,
            adminNote: patch.adminNote === undefined ? existing.adminNote : patch.adminNote,
            resolvedBy,
            resolvedAt,
          })
          .where(eq(feedbackItems.id, id))
          .returning({
            id: feedbackItems.id,
            category: feedbackItems.category,
            status: feedbackItems.status,
            subjectCode: feedbackItems.subjectCode,
            branchSlug: feedbackItems.branchSlug,
            semester: feedbackItems.semester,
            message: feedbackItems.message,
            reporterEmail: feedbackItems.reporterEmail,
            pageUrl: feedbackItems.pageUrl,
            adminNote: feedbackItems.adminNote,
            resolvedBy: feedbackItems.resolvedBy,
            resolvedAt: feedbackItems.resolvedAt,
            createdAt: feedbackItems.createdAt,
          });

        if (!row) {
          throw new NotFoundError('Feedback item not found');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'feedback.update',
          entityType: 'feedback_item',
          entityId: row.id,
          diffSummary: { from: existing.status, to: row.status },
          ipAddress: ctx.ipAddress,
        });

        return row;
      });

      return {
        item: {
          ...updated,
          resolvedAt: updated.resolvedAt ? updated.resolvedAt.toISOString() : null,
          createdAt: updated.createdAt.toISOString(),
        },
      };
    },

    async deleteFeedback(id, ctx) {
      await orm.transaction(async (tx) => {
        const [deleted] = await tx
          .delete(feedbackItems)
          .where(eq(feedbackItems.id, id))
          .returning({ id: feedbackItems.id, category: feedbackItems.category });

        if (!deleted) {
          throw new NotFoundError('Feedback item not found');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'feedback.delete',
          entityType: 'feedback_item',
          entityId: deleted.id,
          diffSummary: { category: deleted.category },
          ipAddress: ctx.ipAddress,
        });
      });
    },
  };
}
