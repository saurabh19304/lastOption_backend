import { describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';

describe('Drizzle schema exports', () => {
  it('exports all domain enums', () => {
    expect(schema.adminRoleEnum.enumValues).toEqual(['founder', 'manager', 'developer', 'editor']);
    expect(schema.publishStatusEnum.enumValues).toEqual(['draft', 'published', 'archived']);
    expect(schema.mstTagEnum.enumValues).toEqual(['MST-1', 'MST-2', 'End-Sem']);
    expect(schema.diagramRenderModeEnum.enumValues).toEqual([
      'line-art',
      'framed-paper',
      'themed-svg',
    ]);
    expect(schema.listingSlotEnum.enumValues).toEqual([
      'popular_now',
      'recently_indexed',
      'featured_hub',
    ]);
    expect(schema.feedbackCategoryEnum.enumValues).toEqual([
      'wrong-answer',
      'missing-pyq',
      'bug',
      'feature',
      'contact',
    ]);
    expect(schema.feedbackStatusEnum.enumValues).toEqual(['open', 'resolved', 'dismissed']);
    expect(schema.mediaPurposeEnum.enumValues).toEqual(['diagram', 'pyq-scan', 'pyq-pdf']);
    expect(schema.mediaStatusEnum.enumValues).toEqual(['pending', 'attached', 'orphaned']);
  });

  it('exports all core tables and relations', () => {
    expect(schema.adminUsers).toBeDefined();
    expect(schema.adminSessions).toBeDefined();
    expect(schema.auditLogs).toBeDefined();
    expect(schema.branches).toBeDefined();
    expect(schema.subjects).toBeDefined();
    expect(schema.subjectOfferings).toBeDefined();
    expect(schema.unitWeightages).toBeDefined();
    expect(schema.pyqPapers).toBeDefined();
    expect(schema.pyqSolvedItems).toBeDefined();
    expect(schema.questions).toBeDefined();
    expect(schema.diagrams).toBeDefined();
    expect(schema.revisionBlocks).toBeDefined();
    expect(schema.featuredListings).toBeDefined();
    expect(schema.examTimetableEntries).toBeDefined();
    expect(schema.feedbackItems).toBeDefined();
    expect(schema.mediaAssets).toBeDefined();
    expect(schema.subjectsRelations).toBeDefined();
    expect(schema.pyqPapersRelations).toBeDefined();
  });
});
