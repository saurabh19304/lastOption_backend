import { relations } from 'drizzle-orm';
import { adminSessions, adminUsers, auditLogs } from './auth';
import { branches, subjectOfferings, subjects, unitWeightages } from './catalog';
import { diagrams, questions, revisionBlocks } from './content';
import { examTimetableEntries, featuredListings, feedbackItems, mediaAssets } from './ops';
import { pyqPapers, pyqSolvedItems } from './pyqs';

export const adminUsersRelations = relations(adminUsers, ({ many }) => ({
  sessions: many(adminSessions),
  auditLogs: many(auditLogs),
  resolvedFeedback: many(feedbackItems),
  uploadedMedia: many(mediaAssets),
}));

export const adminSessionsRelations = relations(adminSessions, ({ one }) => ({
  user: one(adminUsers, {
    fields: [adminSessions.userId],
    references: [adminUsers.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(adminUsers, {
    fields: [auditLogs.actorId],
    references: [adminUsers.id],
  }),
}));

export const branchesRelations = relations(branches, ({ many }) => ({
  canonicalSubjects: many(subjects),
  offerings: many(subjectOfferings),
  timetableEntries: many(examTimetableEntries),
}));

export const subjectsRelations = relations(subjects, ({ one, many }) => ({
  canonicalBranch: one(branches, {
    fields: [subjects.canonicalBranchSlug],
    references: [branches.slug],
  }),
  offerings: many(subjectOfferings),
  unitWeightages: many(unitWeightages),
  questions: many(questions),
  diagrams: many(diagrams),
  revisionBlocks: many(revisionBlocks),
  pyqPapers: many(pyqPapers),
  featuredListings: many(featuredListings),
  timetableEntries: many(examTimetableEntries),
  feedbackItems: many(feedbackItems),
}));

export const subjectOfferingsRelations = relations(subjectOfferings, ({ one }) => ({
  subject: one(subjects, {
    fields: [subjectOfferings.subjectId],
    references: [subjects.id],
  }),
  branch: one(branches, {
    fields: [subjectOfferings.branchSlug],
    references: [branches.slug],
  }),
}));

export const unitWeightagesRelations = relations(unitWeightages, ({ one }) => ({
  subject: one(subjects, {
    fields: [unitWeightages.subjectId],
    references: [subjects.id],
  }),
}));

export const pyqPapersRelations = relations(pyqPapers, ({ one, many }) => ({
  subject: one(subjects, {
    fields: [pyqPapers.subjectId],
    references: [subjects.id],
  }),
  solvedItems: many(pyqSolvedItems),
}));

export const pyqSolvedItemsRelations = relations(pyqSolvedItems, ({ one, many }) => ({
  paper: one(pyqPapers, {
    fields: [pyqSolvedItems.paperId],
    references: [pyqPapers.id],
  }),
  diagrams: many(diagrams),
}));

export const questionsRelations = relations(questions, ({ one, many }) => ({
  subject: one(subjects, {
    fields: [questions.subjectId],
    references: [subjects.id],
  }),
  diagrams: many(diagrams),
}));

export const diagramsRelations = relations(diagrams, ({ one }) => ({
  subject: one(subjects, {
    fields: [diagrams.subjectId],
    references: [subjects.id],
  }),
  question: one(questions, {
    fields: [diagrams.questionId],
    references: [questions.id],
  }),
  pyqSolvedItem: one(pyqSolvedItems, {
    fields: [diagrams.pyqSolvedItemId],
    references: [pyqSolvedItems.id],
  }),
}));

export const revisionBlocksRelations = relations(revisionBlocks, ({ one }) => ({
  subject: one(subjects, {
    fields: [revisionBlocks.subjectId],
    references: [subjects.id],
  }),
}));

export const featuredListingsRelations = relations(featuredListings, ({ one }) => ({
  subject: one(subjects, {
    fields: [featuredListings.subjectId],
    references: [subjects.id],
  }),
}));

export const examTimetableEntriesRelations = relations(examTimetableEntries, ({ one }) => ({
  branch: one(branches, {
    fields: [examTimetableEntries.branchSlug],
    references: [branches.slug],
  }),
  subject: one(subjects, {
    fields: [examTimetableEntries.subjectId],
    references: [subjects.id],
  }),
}));

export const feedbackItemsRelations = relations(feedbackItems, ({ one }) => ({
  subject: one(subjects, {
    fields: [feedbackItems.subjectId],
    references: [subjects.id],
  }),
  resolver: one(adminUsers, {
    fields: [feedbackItems.resolvedBy],
    references: [adminUsers.id],
  }),
}));

export const mediaAssetsRelations = relations(mediaAssets, ({ one }) => ({
  uploader: one(adminUsers, {
    fields: [mediaAssets.uploadedBy],
    references: [adminUsers.id],
  }),
}));
