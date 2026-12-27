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
import { adminUsers } from './auth';
import { branches, subjects } from './catalog';
import {
  feedbackCategoryEnum,
  feedbackStatusEnum,
  listingSlotEnum,
  mediaPurposeEnum,
  mediaStatusEnum,
} from './enums';

export const featuredListings = pgTable(
  'featured_listings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slot: listingSlotEnum('slot').notNull(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    customBadge: text('custom_badge'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('featured_listings_slot_subject_idx').on(table.slot, table.subjectId)],
);

export const examTimetableEntries = pgTable(
  'exam_timetable_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    branchSlug: text('branch_slug')
      .notNull()
      .references(() => branches.slug, { onDelete: 'cascade' }),
    semester: smallint('semester').notNull(),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    subjectCode: text('subject_code').notNull(),
    subjectTitle: text('subject_title').notNull(),
    examDate: timestamp('exam_date', { withTimezone: true }).notNull(),
    sessionTime: text('session_time').notNull(),
    examCycle: text('exam_cycle').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('exam_timetable_branch_sem_date_idx').on(
      table.branchSlug,
      table.semester,
      table.examDate,
    ),
  ],
);

export const feedbackItems = pgTable(
  'feedback_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    category: feedbackCategoryEnum('category').notNull(),
    status: feedbackStatusEnum('status').notNull().default('open'),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
    subjectCode: text('subject_code'),
    branchSlug: text('branch_slug'),
    semester: smallint('semester'),
    message: text('message').notNull(),
    reporterEmail: text('reporter_email'),
    pageUrl: text('page_url'),
    ipHash: text('ip_hash'),
    adminNote: text('admin_note'),
    resolvedBy: uuid('resolved_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('feedback_items_status_created_idx').on(table.status, table.createdAt)],
);

export interface TeamMemberLinks {
  github?: string | null;
  linkedin?: string | null;
  x?: string | null;
  website?: string | null;
}

export const teamMembers = pgTable(
  'team_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    role: text('role').notNull(),
    craft: text('craft').notNull().default('Builder'),
    ownership: text('ownership').notNull().default(''),
    bio: text('bio').notNull().default(''),
    photoUrl: text('photo_url'),
    photoStorageKey: text('photo_storage_key'),
    initials: text('initials').notNull(),
    tier: text('tier').notNull().default('core'),
    links: jsonb('links').$type<TeamMemberLinks>().notNull().default({}),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('team_members_active_sort_idx').on(table.isActive, table.sortOrder)],
);

export const mediaAssets = pgTable(
  'media_assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storageKey: text('storage_key').notNull().unique(),
    publicUrl: text('public_url').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    purpose: mediaPurposeEnum('purpose').notNull(),
    uploadedBy: uuid('uploaded_by').references(() => adminUsers.id, { onDelete: 'set null' }),
    status: mediaStatusEnum('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('media_assets_status_created_idx').on(table.status, table.createdAt)],
);
