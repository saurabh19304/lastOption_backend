import { pgEnum } from 'drizzle-orm/pg-core';

export const adminRoleEnum = pgEnum('admin_role', ['founder', 'manager', 'developer', 'editor']);
export const publishStatusEnum = pgEnum('publish_status', ['draft', 'published', 'archived']);
export const mstTagEnum = pgEnum('mst_tag', ['MST-1', 'MST-2', 'End-Sem']);
export const diagramRenderModeEnum = pgEnum('diagram_render_mode', [
  'line-art',
  'framed-paper',
  'themed-svg',
]);
export const listingSlotEnum = pgEnum('listing_slot', [
  'popular_now',
  'recently_indexed',
  'featured_hub',
]);
export const feedbackCategoryEnum = pgEnum('feedback_category', [
  'wrong-answer',
  'missing-pyq',
  'bug',
  'feature',
  'contact',
]);
export const feedbackStatusEnum = pgEnum('feedback_status', ['open', 'resolved', 'dismissed']);
export const mediaPurposeEnum = pgEnum('media_purpose', ['diagram', 'pyq-scan', 'pyq-pdf']);
export const mediaStatusEnum = pgEnum('media_status', ['pending', 'attached', 'orphaned']);
export const termTypeEnum = pgEnum('term_type', ['semester', 'year']);
