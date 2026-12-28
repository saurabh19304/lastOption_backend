import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '@/lib/errors';
import {
  branchDetailResponseSchema,
  branchParamsSchema,
  branchSummarySchema,
  searchQuerySchema,
  searchResponseSchema,
  semesterDetailResponseSchema,
  semesterParamsSchema,
  sitemapManifestResponseSchema,
  subjectDetailResponseSchema,
  subjectParamsSchema,
} from './catalog.schema';

const PUBLIC_CACHE_CONTROL = 'public, max-age=60, stale-while-revalidate=300';

export async function catalogRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/branches',
    {
      schema: {
        tags: ['Catalog'],
        summary: 'List all RGPV branches with published subject counts',
        response: {
          200: z.object({ branches: z.array(branchSummarySchema) }),
        },
      },
    },
    async (_req, reply) => {
      if (!app.catalogService) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Catalog service unavailable');
      }
      const list = await app.catalogService.listBranches();
      return reply.header('Cache-Control', PUBLIC_CACHE_CONTROL).code(200).send({ branches: list });
    },
  );

  app.get(
    '/branches/:branchSlug',
    {
      schema: {
        tags: ['Catalog'],
        summary: 'Get branch details with published subjects grouped by semester',
        params: branchParamsSchema,
        response: {
          200: branchDetailResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.catalogService) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Catalog service unavailable');
      }
      const { branchSlug } = branchParamsSchema.parse(req.params);
      const detail = await app.catalogService.getBranchDetail(branchSlug);
      return reply.header('Cache-Control', PUBLIC_CACHE_CONTROL).code(200).send(detail);
    },
  );

  app.get(
    '/branches/:branchSlug/semesters/:semester',
    {
      schema: {
        tags: ['Catalog'],
        summary: 'Get semester scheme summary and published subjects for a branch',
        params: semesterParamsSchema,
        response: {
          200: semesterDetailResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.catalogService) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Catalog service unavailable');
      }
      const { branchSlug, semester } = semesterParamsSchema.parse(req.params);
      const detail = await app.catalogService.getSemesterDetail(branchSlug, semester);
      return reply.header('Cache-Control', PUBLIC_CACHE_CONTROL).code(200).send(detail);
    },
  );

  app.get(
    '/subjects/:slug',
    {
      schema: {
        tags: ['Catalog'],
        summary: 'Get full Study Mode + GEO payload for a published subject',
        params: subjectParamsSchema,
        response: {
          200: subjectDetailResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.catalogService) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Catalog service unavailable');
      }
      const { slug } = subjectParamsSchema.parse(req.params);
      const detail = await app.catalogService.getSubjectBySlug(slug);
      return reply.header('Cache-Control', PUBLIC_CACHE_CONTROL).code(200).send(detail);
    },
  );

  app.get(
    '/search',
    {
      schema: {
        tags: ['Catalog'],
        summary: 'Search published subjects by code or title',
        querystring: searchQuerySchema,
        response: {
          200: searchResponseSchema,
        },
      },
    },
    async (req, reply) => {
      if (!app.catalogService) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Catalog service unavailable');
      }
      const query = searchQuerySchema.parse(req.query);
      const result = await app.catalogService.searchSubjects(query);
      return reply.header('Cache-Control', PUBLIC_CACHE_CONTROL).code(200).send(result);
    },
  );

  app.get(
    '/sitemap',
    {
      schema: {
        tags: ['Catalog'],
        summary: 'Return canonical published route manifest for sitemap.ts and llms.txt',
        response: {
          200: sitemapManifestResponseSchema,
        },
      },
    },
    async (_req, reply) => {
      if (!app.catalogService) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Catalog service unavailable');
      }
      const manifest = await app.catalogService.getSitemapManifest();
      return reply.header('Cache-Control', PUBLIC_CACHE_CONTROL).code(200).send(manifest);
    },
  );
}
