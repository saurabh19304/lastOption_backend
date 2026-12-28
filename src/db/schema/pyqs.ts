import {
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { subjects } from './catalog';
import { publishStatusEnum } from './enums';

export interface PyqPageImageJson {
  pageNumber: number;
  storageKey?: string;
  url?: string;
  alt: string;
  caption?: string;
}

export const pyqPapers = pgTable(
  'pyq_papers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    sessionSlug: text('session_slug').notNull(),
    sessionLabel: text('session_label').notNull(),
    year: smallint('year').notNull(),
    paperCode: text('paper_code').notNull(),
    pdfStorageKey: text('pdf_storage_key'),
    pdfPublicUrl: text('pdf_public_url'),
    pageImages: jsonb('page_images').$type<PyqPageImageJson[]>().notNull().default([]),
    status: publishStatusEnum('status').notNull().default('draft'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('pyq_papers_subject_session_idx').on(table.subjectId, table.sessionSlug)],
);

export const pyqSolvedItems = pgTable(
  'pyq_solved_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    paperId: uuid('paper_id')
      .notNull()
      .references(() => pyqPapers.id, { onDelete: 'cascade' }),
    qNo: text('q_no').notNull(),
    unitNumber: smallint('unit_number').notNull(),
    marks: smallint('marks').notNull(),
    questionText: text('question_text').notNull(),
    solutionSteps: jsonb('solution_steps').$type<string[]>().notNull().default([]),
    examTip: text('exam_tip'),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('pyq_solved_items_paper_sort_idx').on(table.paperId, table.sortOrder)],
);
