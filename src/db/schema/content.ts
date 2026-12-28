import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { subjects } from './catalog';
import { diagramRenderModeEnum } from './enums';
import { pyqSolvedItems } from './pyqs';

export const questions = pgTable(
  'questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    unitNumber: smallint('unit_number').notNull(),
    marks: smallint('marks').notNull(),
    askedCount: smallint('asked_count').notNull().default(1),
    estMinutes: smallint('est_minutes').notNull().default(15),
    sessions: jsonb('sessions').$type<string[]>().notNull().default([]),
    questionText: text('question_text').notNull(),
    answerPoints: jsonb('answer_points').$type<string[]>().notNull().default([]),
    hinglishPoints: jsonb('hinglish_points').$type<string[]>().notNull().default([]),
    examFormulaOrKey: text('exam_formula_or_key'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('questions_subject_unit_asked_idx').on(
      table.subjectId,
      table.unitNumber,
      table.askedCount,
    ),
  ],
);

export const diagrams = pgTable(
  'diagrams',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    questionId: uuid('question_id').references(() => questions.id, { onDelete: 'cascade' }),
    pyqSolvedItemId: uuid('pyq_solved_item_id').references(() => pyqSolvedItems.id, {
      onDelete: 'cascade',
    }),
    title: text('title').notNull(),
    caption: text('caption').notNull(),
    alt: text('alt').notNull(),
    storageKey: text('storage_key'),
    publicUrl: text('public_url'),
    svgMarkup: text('svg_markup'),
    renderMode: diagramRenderModeEnum('render_mode').notNull().default('line-art'),
    aspectRatio: text('aspect_ratio'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('diagrams_question_id_idx').on(table.questionId),
    index('diagrams_pyq_solved_item_id_idx').on(table.pyqSolvedItemId),
  ],
);

export const revisionBlocks = pgTable('revision_blocks', {
  id: uuid('id').defaultRandom().primaryKey(),
  subjectId: uuid('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  unitNumber: smallint('unit_number').notNull(),
  heading: text('heading').notNull(),
  bullets: jsonb('bullets').$type<string[]>().notNull().default([]),
  formulas: jsonb('formulas').$type<string[]>().notNull().default([]),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
