import { desc, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type { z } from 'zod';
import type * as schema from '@/db/schema';
import { mediaAssets } from '@/db/schema';
import { recordAuditLog } from '@/lib/audit';
import { NotFoundError } from '@/lib/errors';
import type { R2Client } from '@/lib/r2';
import type { AdminMutationContext } from '@/modules/admin-content/admin-content.service';
import type {
  listMediaQuerySchema,
  mediaStatusSchema,
  presignMediaBodySchema,
} from './admin-media.schema';

export interface AdminMediaServiceDeps {
  orm: PostgresJsDatabase<typeof schema>;
  r2: R2Client;
}

type MediaStatus = z.infer<typeof mediaStatusSchema>;

export interface AdminMediaService {
  listAssets: (query: z.infer<typeof listMediaQuerySchema>) => Promise<Record<string, unknown>>;
  presignUpload: (
    input: z.infer<typeof presignMediaBodySchema>,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  updateStatus: (
    assetId: string,
    status: MediaStatus,
    ctx: AdminMutationContext,
  ) => Promise<Record<string, unknown>>;
  deleteAsset: (assetId: string, ctx: AdminMutationContext) => Promise<void>;
}

export function createAdminMediaService(deps: AdminMediaServiceDeps): AdminMediaService {
  const { orm, r2 } = deps;

  return {
    async listAssets(query) {
      const rows = await orm
        .select()
        .from(mediaAssets)
        .where(query.status ? eq(mediaAssets.status, query.status) : undefined)
        .orderBy(desc(mediaAssets.createdAt))
        .limit(query.limit);
      return { items: rows };
    },

    async presignUpload(input, ctx) {
      const presigned = await r2.createPresignedUpload({
        purpose: input.purpose,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        subjectSlug: input.subjectSlug,
      });

      const asset = await orm.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(mediaAssets)
          .values({
            storageKey: presigned.storageKey,
            publicUrl: presigned.publicUrl,
            mimeType: input.mimeType,
            sizeBytes: input.sizeBytes,
            purpose: input.purpose,
            uploadedBy: ctx.actorId,
            status: 'pending',
          })
          .returning({ id: mediaAssets.id });

        if (!inserted) {
          throw new Error('Failed to record media asset');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'media.presign',
          entityType: 'media_asset',
          entityId: inserted.id,
          diffSummary: {
            purpose: input.purpose,
            mimeType: input.mimeType,
            sizeBytes: input.sizeBytes,
          },
          ipAddress: ctx.ipAddress,
        });
        return inserted;
      });

      return {
        assetId: asset.id,
        storageKey: presigned.storageKey,
        publicUrl: presigned.publicUrl,
        uploadUrl: presigned.uploadUrl,
        expiresInSeconds: presigned.expiresInSeconds,
      };
    },

    async updateStatus(assetId, status, ctx) {
      const updated = await orm.transaction(async (tx) => {
        const [row] = await tx
          .update(mediaAssets)
          .set({ status })
          .where(eq(mediaAssets.id, assetId))
          .returning();

        if (!row) {
          throw new NotFoundError('Media asset not found');
        }

        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'media.status',
          entityType: 'media_asset',
          entityId: row.id,
          diffSummary: { status },
          ipAddress: ctx.ipAddress,
        });
        return row;
      });

      return { asset: updated };
    },

    async deleteAsset(assetId, ctx) {
      const [existing] = await orm
        .select()
        .from(mediaAssets)
        .where(eq(mediaAssets.id, assetId))
        .limit(1);

      if (!existing) {
        throw new NotFoundError('Media asset not found');
      }

      await r2.deleteObject(existing.storageKey);

      await orm.transaction(async (tx) => {
        await tx.delete(mediaAssets).where(eq(mediaAssets.id, existing.id));
        await recordAuditLog(tx, {
          actorId: ctx.actorId,
          action: 'media.delete',
          entityType: 'media_asset',
          entityId: existing.id,
          diffSummary: { storageKey: existing.storageKey },
          ipAddress: ctx.ipAddress,
        });
      });
    },
  };
}
