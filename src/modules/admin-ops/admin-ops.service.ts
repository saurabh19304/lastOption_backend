import { and, asc, desc, eq, type SQL, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '@/db/schema';
import {
  adminUsers,
  auditLogs,
  branches,
  diagrams,
  feedbackItems,
  mediaAssets,
  pyqPapers,
  questions,
  subjects,
} from '@/db/schema';
import { recordAuditLog } from '@/lib/audit';
import { CACHE_KEYS, type CacheClient, invalidateCacheKeys } from '@/lib/cache';
import type { Revalidator } from '@/lib/revalidate';
import type { AdminMutationContext } from '@/modules/admin-content/admin-content.service';
import type { AuditLogsQuery, ManualRevalidateBody } from './admin-ops.schema';

export interface AdminOpsServiceDeps {
  orm: PostgresJsDatabase<typeof schema>;
  redis: CacheClient;
  revalidator: Revalidator;
}

export interface AdminOpsService {
  getOverview: () => Promise<Record<string, unknown>>;
  listAuditLogs: (query: AuditLogsQuery) => Promise<Record<string, unknown>>;
  triggerRevalidate: (
    body: ManualRevalidateBody,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
}

const STALE_VERIFY_MS = 1000 * 60 * 60 * 24 * 120; // 120 days

export function createAdminOpsService(deps: AdminOpsServiceDeps): AdminOpsService {
  const { orm, redis, revalidator } = deps;

  return {
    async getOverview() {
      const [
        allBranches,
        allSubjects,
        questionCountRows,
        diagramCountRows,
        publishedPyqRows,
        openFeedbackRows,
        pendingMediaRows,
        diagramBySubject,
        pyqBySubject,
      ] = await Promise.all([
        orm.select().from(branches).orderBy(asc(branches.sortOrder)),
        orm
          .select({
            id: subjects.id,
            slug: subjects.slug,
            code: subjects.code,
            title: subjects.title,
            canonicalBranchSlug: subjects.canonicalBranchSlug,
            status: subjects.status,
            entitySummary: subjects.entitySummary,
            lastVerifiedAt: subjects.lastVerifiedAt,
          })
          .from(subjects),
        orm.select({ count: sql<number>`count(*)::int` }).from(questions),
        orm.select({ count: sql<number>`count(*)::int` }).from(diagrams),
        orm
          .select({ count: sql<number>`count(*)::int` })
          .from(pyqPapers)
          .where(eq(pyqPapers.status, 'published')),
        orm
          .select({ count: sql<number>`count(*)::int` })
          .from(feedbackItems)
          .where(eq(feedbackItems.status, 'open')),
        orm
          .select({ count: sql<number>`count(*)::int` })
          .from(mediaAssets)
          .where(eq(mediaAssets.status, 'pending')),
        orm
          .select({
            subjectId: diagrams.subjectId,
            count: sql<number>`count(*)::int`,
          })
          .from(diagrams)
          .groupBy(diagrams.subjectId),
        orm
          .select({
            subjectId: pyqPapers.subjectId,
            count: sql<number>`count(*)::int`,
          })
          .from(pyqPapers)
          .groupBy(pyqPapers.subjectId),
      ]);

      const diagramSet = new Set(
        diagramBySubject.filter((r) => r.count > 0).map((r) => r.subjectId),
      );
      const pyqSet = new Set(pyqBySubject.filter((r) => r.count > 0).map((r) => r.subjectId));

      let publishedSubjects = 0;
      let draftSubjects = 0;

      const branchStats = new Map<
        string,
        { publishedSubjects: number; draftSubjects: number; pyqCoveredSubjects: number }
      >();

      const staleCutoff = Date.now() - STALE_VERIFY_MS;
      const readinessQueue: Array<{
        slug: string;
        code: string;
        title: string;
        status: string;
        issues: string[];
      }> = [];

      for (const s of allSubjects) {
        if (s.status === 'published') publishedSubjects += 1;
        if (s.status === 'draft') draftSubjects += 1;

        const stat = branchStats.get(s.canonicalBranchSlug) ?? {
          publishedSubjects: 0,
          draftSubjects: 0,
          pyqCoveredSubjects: 0,
        };
        if (s.status === 'published') stat.publishedSubjects += 1;
        if (s.status === 'draft') stat.draftSubjects += 1;
        if (pyqSet.has(s.id)) stat.pyqCoveredSubjects += 1;
        branchStats.set(s.canonicalBranchSlug, stat);

        const issues: string[] = [];
        if (s.entitySummary.trim().length === 0) issues.push('missing_entity_summary');
        if (!diagramSet.has(s.id)) issues.push('missing_diagrams');
        if (!pyqSet.has(s.id)) issues.push('missing_pyqs');
        if (!s.lastVerifiedAt || s.lastVerifiedAt.getTime() < staleCutoff) {
          issues.push('stale_verification');
        }

        if (issues.length > 0 && readinessQueue.length < 20) {
          readinessQueue.push({
            slug: s.slug,
            code: s.code,
            title: s.title,
            status: s.status,
            issues,
          });
        }
      }

      return {
        kpis: {
          totalSubjects: allSubjects.length,
          publishedSubjects,
          draftSubjects,
          totalQuestions: questionCountRows[0]?.count ?? 0,
          totalDiagrams: diagramCountRows[0]?.count ?? 0,
          publishedPyqPapers: publishedPyqRows[0]?.count ?? 0,
          openFeedbackCount: openFeedbackRows[0]?.count ?? 0,
          pendingMediaCount: pendingMediaRows[0]?.count ?? 0,
        },
        branchCoverage: allBranches.map((b) => {
          const stat = branchStats.get(b.slug);
          return {
            slug: b.slug,
            code: b.code,
            name: b.name,
            publishedSubjects: stat?.publishedSubjects ?? 0,
            draftSubjects: stat?.draftSubjects ?? 0,
            pyqCoveredSubjects: stat?.pyqCoveredSubjects ?? 0,
          };
        }),
        readinessQueue,
      };
    },

    async listAuditLogs(query) {
      const conditions: SQL[] = [];
      if (query.action) {
        conditions.push(eq(auditLogs.action, query.action));
      }
      if (query.entityType) {
        conditions.push(eq(auditLogs.entityType, query.entityType));
      }
      if (query.actorId) {
        conditions.push(eq(auditLogs.actorId, query.actorId));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const offset = (query.page - 1) * query.limit;

      const [rows, totalRows] = await Promise.all([
        orm
          .select({
            id: auditLogs.id,
            action: auditLogs.action,
            entityType: auditLogs.entityType,
            entityId: auditLogs.entityId,
            diffSummary: auditLogs.diffSummary,
            ipAddress: auditLogs.ipAddress,
            createdAt: auditLogs.createdAt,
            actorId: adminUsers.id,
            actorName: adminUsers.name,
            actorEmail: adminUsers.email,
          })
          .from(auditLogs)
          .leftJoin(adminUsers, eq(auditLogs.actorId, adminUsers.id))
          .where(whereClause)
          .orderBy(desc(auditLogs.createdAt))
          .limit(query.limit)
          .offset(offset),
        orm.select({ count: sql<number>`count(*)::int` }).from(auditLogs).where(whereClause),
      ]);

      const total = totalRows[0]?.count ?? 0;

      return {
        items: rows.map((r) => ({
          id: r.id,
          action: r.action,
          entityType: r.entityType,
          entityId: r.entityId,
          diffSummary: r.diffSummary,
          ipAddress: r.ipAddress,
          createdAt: r.createdAt.toISOString(),
          actor:
            r.actorId && r.actorName && r.actorEmail
              ? { id: r.actorId, name: r.actorName, email: r.actorEmail }
              : null,
        })),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        },
      };
    },

    async triggerRevalidate(body, ctx) {
      let cacheCleared = false;
      if (body.clearCatalogCache) {
        await invalidateCacheKeys(redis, [
          CACHE_KEYS.branches,
          CACHE_KEYS.sitemap,
          CACHE_KEYS.listings,
        ]);
        cacheCleared = true;
      }

      const revalidation = await revalidator.revalidate({
        tags: body.tags,
        paths: body.paths,
      });

      await recordAuditLog(orm, {
        actorId: ctx.actorId,
        action: 'ops.revalidate',
        entityType: 'ops',
        entityId: 'frontend-isr',
        diffSummary: {
          tags: body.tags,
          paths: body.paths,
          clearCatalogCache: body.clearCatalogCache,
          revalidation,
        },
        ipAddress: ctx.ipAddress,
      });

      return {
        ok: true,
        cacheCleared,
        revalidation,
      };
    },
  };
}
