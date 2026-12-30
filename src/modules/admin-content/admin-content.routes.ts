import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AppError, UnauthorizedError } from '@/lib/errors';
import { requireAdmin, requirePermission } from '@/modules/auth/auth.guard';
import {
  adminSubjectsQuerySchema,
  createDiagramBodySchema,
  createPyqPaperBodySchema,
  createPyqSolvedItemBodySchema,
  createQuestionBodySchema,
  createSubjectBodySchema,
  createTimetableBodySchema,
  listingSlotParamsSchema,
  replaceListingSlotBodySchema,
  replaceOfferingsBodySchema,
  replaceRevisionBlocksBodySchema,
  replaceUnitsBodySchema,
  setSubjectStatusBodySchema,
  slugParamsSchema,
  subjectDiagramParamsSchema,
  subjectPaperItemParamsSchema,
  subjectPaperParamsSchema,
  subjectQuestionParamsSchema,
  timetableQuerySchema,
  updateDiagramBodySchema,
  updatePyqPaperBodySchema,
  updatePyqSolvedItemBodySchema,
  updateQuestionBodySchema,
  updateSubjectBodySchema,
  updateTimetableBodySchema,
  uuidParamsSchema,
} from './admin-content.schema';
import type { AdminMutationContext } from './admin-content.service';

function getCtx(req: FastifyRequest): AdminMutationContext {
  if (!req.adminUser) {
    throw new UnauthorizedError('Authentication required');
  }
  return { actorId: req.adminUser.id, ipAddress: req.ip ?? null };
}

export async function adminContentRoutes(app: FastifyInstance): Promise<void> {
  function requireService() {
    if (!app.adminContentService) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Admin content service unavailable');
    }
    return app.adminContentService;
  }

  // Subjects
  app.get(
    '/subjects',
    {
      preValidation: [requireAdmin, requirePermission('subjects.read')],
      schema: { tags: ['Admin Content'], querystring: adminSubjectsQuerySchema },
    },
    async (req, reply) => {
      const data = await requireService().listSubjects(adminSubjectsQuerySchema.parse(req.query));
      return reply.code(200).send(data);
    },
  );

  app.post(
    '/subjects',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: { tags: ['Admin Content'], body: createSubjectBodySchema },
    },
    async (req, reply) => {
      const data = await requireService().createSubject(
        createSubjectBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(201).send(data);
    },
  );

  app.get(
    '/subjects/:slug',
    {
      preValidation: [requireAdmin, requirePermission('subjects.read')],
      schema: { tags: ['Admin Content'], params: slugParamsSchema },
    },
    async (req, reply) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const data = await requireService().getSubjectDetail(slug);
      return reply.code(200).send(data);
    },
  );

  app.patch(
    '/subjects/:slug',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: { tags: ['Admin Content'], params: slugParamsSchema, body: updateSubjectBodySchema },
    },
    async (req, reply) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const data = await requireService().updateSubject(
        slug,
        updateSubjectBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(200).send(data);
    },
  );

  app.patch(
    '/subjects/:slug/status',
    {
      preValidation: [requireAdmin, requirePermission('subjects.publish')],
      schema: {
        tags: ['Admin Content'],
        params: slugParamsSchema,
        body: setSubjectStatusBodySchema,
      },
    },
    async (req, reply) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const { status } = setSubjectStatusBodySchema.parse(req.body);
      const data = await requireService().setSubjectStatus(slug, status, getCtx(req));
      return reply.code(200).send(data);
    },
  );

  app.delete(
    '/subjects/:slug',
    {
      preValidation: [requireAdmin, requirePermission('subjects.delete')],
      schema: { tags: ['Admin Content'], params: slugParamsSchema },
    },
    async (req, reply) => {
      const { slug } = slugParamsSchema.parse(req.params);
      await requireService().deleteSubject(slug, getCtx(req));
      return reply.code(200).send({ ok: true });
    },
  );

  // Offerings, Units, Revision Blocks
  app.put(
    '/subjects/:slug/offerings',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: {
        tags: ['Admin Content'],
        params: slugParamsSchema,
        body: replaceOfferingsBodySchema,
      },
    },
    async (req, reply) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const { offerings } = replaceOfferingsBodySchema.parse(req.body);
      const data = await requireService().replaceSubjectOfferings(slug, offerings, getCtx(req));
      return reply.code(200).send(data);
    },
  );

  app.put(
    '/subjects/:slug/units',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: { tags: ['Admin Content'], params: slugParamsSchema, body: replaceUnitsBodySchema },
    },
    async (req, reply) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const { units } = replaceUnitsBodySchema.parse(req.body);
      const data = await requireService().replaceUnitWeightages(slug, units, getCtx(req));
      return reply.code(200).send(data);
    },
  );

  app.put(
    '/subjects/:slug/revision-blocks',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: {
        tags: ['Admin Content'],
        params: slugParamsSchema,
        body: replaceRevisionBlocksBodySchema,
      },
    },
    async (req, reply) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const { blocks } = replaceRevisionBlocksBodySchema.parse(req.body);
      const data = await requireService().replaceRevisionBlocks(slug, blocks, getCtx(req));
      return reply.code(200).send(data);
    },
  );

  // Questions
  app.post(
    '/subjects/:slug/questions',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: { tags: ['Admin Content'], params: slugParamsSchema, body: createQuestionBodySchema },
    },
    async (req, reply) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const data = await requireService().createQuestion(
        slug,
        createQuestionBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(201).send(data);
    },
  );

  app.patch(
    '/subjects/:slug/questions/:questionId',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: {
        tags: ['Admin Content'],
        params: subjectQuestionParamsSchema,
        body: updateQuestionBodySchema,
      },
    },
    async (req, reply) => {
      const { slug, questionId } = subjectQuestionParamsSchema.parse(req.params);
      const data = await requireService().updateQuestion(
        slug,
        questionId,
        updateQuestionBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(200).send(data);
    },
  );

  app.delete(
    '/subjects/:slug/questions/:questionId',
    {
      preValidation: [requireAdmin, requirePermission('subjects.delete')],
      schema: { tags: ['Admin Content'], params: subjectQuestionParamsSchema },
    },
    async (req, reply) => {
      const { slug, questionId } = subjectQuestionParamsSchema.parse(req.params);
      await requireService().deleteQuestion(slug, questionId, getCtx(req));
      return reply.code(200).send({ ok: true });
    },
  );

  // Diagrams
  app.post(
    '/subjects/:slug/diagrams',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: { tags: ['Admin Content'], params: slugParamsSchema, body: createDiagramBodySchema },
    },
    async (req, reply) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const data = await requireService().createDiagram(
        slug,
        createDiagramBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(201).send(data);
    },
  );

  app.patch(
    '/subjects/:slug/diagrams/:diagramId',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: {
        tags: ['Admin Content'],
        params: subjectDiagramParamsSchema,
        body: updateDiagramBodySchema,
      },
    },
    async (req, reply) => {
      const { slug, diagramId } = subjectDiagramParamsSchema.parse(req.params);
      const data = await requireService().updateDiagram(
        slug,
        diagramId,
        updateDiagramBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(200).send(data);
    },
  );

  app.delete(
    '/subjects/:slug/diagrams/:diagramId',
    {
      preValidation: [requireAdmin, requirePermission('subjects.delete')],
      schema: { tags: ['Admin Content'], params: subjectDiagramParamsSchema },
    },
    async (req, reply) => {
      const { slug, diagramId } = subjectDiagramParamsSchema.parse(req.params);
      await requireService().deleteDiagram(slug, diagramId, getCtx(req));
      return reply.code(200).send({ ok: true });
    },
  );

  // PYQs & Solved Items
  app.post(
    '/subjects/:slug/pyqs',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: { tags: ['Admin Content'], params: slugParamsSchema, body: createPyqPaperBodySchema },
    },
    async (req, reply) => {
      const { slug } = slugParamsSchema.parse(req.params);
      const data = await requireService().createPyqPaper(
        slug,
        createPyqPaperBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(201).send(data);
    },
  );

  app.patch(
    '/subjects/:slug/pyqs/:paperId',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: {
        tags: ['Admin Content'],
        params: subjectPaperParamsSchema,
        body: updatePyqPaperBodySchema,
      },
    },
    async (req, reply) => {
      const { slug, paperId } = subjectPaperParamsSchema.parse(req.params);
      const data = await requireService().updatePyqPaper(
        slug,
        paperId,
        updatePyqPaperBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(200).send(data);
    },
  );

  app.delete(
    '/subjects/:slug/pyqs/:paperId',
    {
      preValidation: [requireAdmin, requirePermission('subjects.delete')],
      schema: { tags: ['Admin Content'], params: subjectPaperParamsSchema },
    },
    async (req, reply) => {
      const { slug, paperId } = subjectPaperParamsSchema.parse(req.params);
      await requireService().deletePyqPaper(slug, paperId, getCtx(req));
      return reply.code(200).send({ ok: true });
    },
  );

  app.post(
    '/subjects/:slug/pyqs/:paperId/items',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: {
        tags: ['Admin Content'],
        params: subjectPaperParamsSchema,
        body: createPyqSolvedItemBodySchema,
      },
    },
    async (req, reply) => {
      const { slug, paperId } = subjectPaperParamsSchema.parse(req.params);
      const data = await requireService().createPyqSolvedItem(
        slug,
        paperId,
        createPyqSolvedItemBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(201).send(data);
    },
  );

  app.patch(
    '/subjects/:slug/pyqs/:paperId/items/:itemId',
    {
      preValidation: [requireAdmin, requirePermission('subjects.write')],
      schema: {
        tags: ['Admin Content'],
        params: subjectPaperItemParamsSchema,
        body: updatePyqSolvedItemBodySchema,
      },
    },
    async (req, reply) => {
      const { slug, paperId, itemId } = subjectPaperItemParamsSchema.parse(req.params);
      const data = await requireService().updatePyqSolvedItem(
        slug,
        paperId,
        itemId,
        updatePyqSolvedItemBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(200).send(data);
    },
  );

  app.delete(
    '/subjects/:slug/pyqs/:paperId/items/:itemId',
    {
      preValidation: [requireAdmin, requirePermission('subjects.delete')],
      schema: { tags: ['Admin Content'], params: subjectPaperItemParamsSchema },
    },
    async (req, reply) => {
      const { slug, paperId, itemId } = subjectPaperItemParamsSchema.parse(req.params);
      await requireService().deletePyqSolvedItem(slug, paperId, itemId, getCtx(req));
      return reply.code(200).send({ ok: true });
    },
  );

  // Featured Listings
  app.get(
    '/listings',
    {
      preValidation: [requireAdmin, requirePermission('listings.manage')],
      schema: { tags: ['Admin Content'] },
    },
    async (_req, reply) => {
      const data = await requireService().listFeaturedListings();
      return reply.code(200).send(data);
    },
  );

  app.put(
    '/listings/:slot',
    {
      preValidation: [requireAdmin, requirePermission('listings.manage')],
      schema: {
        tags: ['Admin Content'],
        params: listingSlotParamsSchema,
        body: replaceListingSlotBodySchema,
      },
    },
    async (req, reply) => {
      const { slot } = listingSlotParamsSchema.parse(req.params);
      const { items } = replaceListingSlotBodySchema.parse(req.body);
      const data = await requireService().replaceFeaturedListingSlot(slot, items, getCtx(req));
      return reply.code(200).send(data);
    },
  );

  // Exam Timetable
  app.get(
    '/timetable',
    {
      preValidation: [requireAdmin, requirePermission('timetable.manage')],
      schema: { tags: ['Admin Content'], querystring: timetableQuerySchema },
    },
    async (req, reply) => {
      const data = await requireService().listTimetableEntries(
        timetableQuerySchema.parse(req.query),
      );
      return reply.code(200).send(data);
    },
  );

  app.post(
    '/timetable',
    {
      preValidation: [requireAdmin, requirePermission('timetable.manage')],
      schema: { tags: ['Admin Content'], body: createTimetableBodySchema },
    },
    async (req, reply) => {
      const data = await requireService().createTimetableEntry(
        createTimetableBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(201).send(data);
    },
  );

  app.patch(
    '/timetable/:id',
    {
      preValidation: [requireAdmin, requirePermission('timetable.manage')],
      schema: {
        tags: ['Admin Content'],
        params: uuidParamsSchema,
        body: updateTimetableBodySchema,
      },
    },
    async (req, reply) => {
      const { id } = uuidParamsSchema.parse(req.params);
      const data = await requireService().updateTimetableEntry(
        id,
        updateTimetableBodySchema.parse(req.body),
        getCtx(req),
      );
      return reply.code(200).send(data);
    },
  );

  app.delete(
    '/timetable/:id',
    {
      preValidation: [requireAdmin, requirePermission('timetable.manage')],
      schema: { tags: ['Admin Content'], params: uuidParamsSchema },
    },
    async (req, reply) => {
      const { id } = uuidParamsSchema.parse(req.params);
      await requireService().deleteTimetableEntry(id, getCtx(req));
      return reply.code(200).send({ ok: true });
    },
  );
}
