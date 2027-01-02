import {
  boolean,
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
import { mstTagEnum, publishStatusEnum, termTypeEnum } from './enums';

export const universities = pgTable('universities', {
  slug: text('slug').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  city: text('city'),
  status: publishStatusEnum('status').notNull().default('draft'),
  isDefault: boolean('is_default').notNull().default(false),
  sortOrder: smallint('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const courses = pgTable(
  'courses',
  {
    slug: text('slug').primaryKey(),
    universitySlug: text('university_slug')
      .notNull()
      .references(() => universities.slug, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    termType: termTypeEnum('term_type').notNull().default('semester'),
    totalTerms: smallint('total_terms').notNull().default(8),
    status: publishStatusEnum('status').notNull().default('draft'),
    isDefault: boolean('is_default').notNull().default(false),
    sortOrder: smallint('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('courses_university_status_idx').on(table.universitySlug, table.status)],
);

export const branches = pgTable(
  'branches',
  {
    slug: text('slug').primaryKey(),
    universitySlug: text('university_slug')
      .notNull()
      .default('rgpv')
      .references(() => universities.slug, { onDelete: 'restrict' }),
    courseSlug: text('course_slug')
      .notNull()
      .default('rgpv-btech')
      .references(() => courses.slug, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    status: publishStatusEnum('status').notNull().default('published'),
    sortOrder: smallint('sort_order').notNull().default(0),
    isCanonicalFirstYear: boolean('is_canonical_first_year').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('branches_uni_course_status_idx').on(
      table.universitySlug,
      table.courseSlug,
      table.status,
    ),
  ],
);

export const subjects = pgTable(
  'subjects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    code: text('code').notNull(),
    title: text('title').notNull(),
    canonicalBranchSlug: text('canonical_branch_slug')
      .notNull()
      .references(() => branches.slug, { onDelete: 'restrict' }),
    canonicalSemester: smallint('canonical_semester').notNull(),
    groupTag: text('group_tag').$type<'A' | 'B'>(),
    isElective: boolean('is_elective').notNull().default(false),
    electiveGroup: text('elective_group'),
    credits: smallint('credits').notNull().default(4),
    schemeTheoryMarks: smallint('scheme_theory_marks').notNull().default(70),
    schemeMidSemMarks: smallint('scheme_mid_sem_marks').notNull().default(20),
    schemeQuizMarks: smallint('scheme_quiz_marks').notNull().default(10),
    status: publishStatusEnum('status').notNull().default('draft'),
    papersChecked: integer('papers_checked').notNull().default(0),
    repeatRatePercent: smallint('repeat_rate_percent').notNull().default(0),
    entitySummary: text('entity_summary').notNull().default(''),
    lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('subjects_branch_sem_status_idx').on(
      table.canonicalBranchSlug,
      table.canonicalSemester,
      table.status,
    ),
  ],
);

export const subjectOfferings = pgTable(
  'subject_offerings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    branchSlug: text('branch_slug')
      .notNull()
      .references(() => branches.slug, { onDelete: 'cascade' }),
    semester: smallint('semester').notNull(),
    isCanonical: boolean('is_canonical').notNull().default(false),
  },
  (table) => [
    uniqueIndex('subject_offerings_unique_idx').on(
      table.subjectId,
      table.branchSlug,
      table.semester,
    ),
  ],
);

export const unitWeightages = pgTable(
  'unit_weightages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    unitNumber: smallint('unit_number').notNull(),
    title: text('title').notNull(),
    marksAsked: smallint('marks_asked').notNull().default(0),
    weightPercent: smallint('weight_percent').notNull().default(20),
    repeatPercent: smallint('repeat_percent').notNull().default(0),
    estStudyMinutes: smallint('est_study_minutes').notNull().default(45),
    mstTag: mstTagEnum('mst_tag').notNull(),
    syllabusTopics: jsonb('syllabus_topics').$type<string[]>().notNull().default([]),
    highRepeatTopics: jsonb('high_repeat_topics').$type<string[]>().notNull().default([]),
  },
  (table) => [
    uniqueIndex('unit_weightages_subject_unit_idx').on(table.subjectId, table.unitNumber),
  ],
);
