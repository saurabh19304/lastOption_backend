export const ADMIN_PERMISSIONS = [
  'overview.view',
  'subjects.read',
  'subjects.write',
  'subjects.publish',
  'subjects.delete',
  'listings.manage',
  'timetable.manage',
  'import.run',
  'media.read',
  'media.upload',
  'media.delete',
  'roster.manage',
  'feedback.read',
  'feedback.manage',
  'feedback.delete',
  'ops.audit',
  'ops.revalidate',
  'access.manage',
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const ALL_ADMIN_PERMISSIONS: AdminPermission[] = [...ADMIN_PERMISSIONS];

export type PermissionGroup =
  | 'Overview'
  | 'Subjects'
  | 'Listings & Timetable'
  | 'Import'
  | 'Media'
  | 'Team Roster'
  | 'Feedback'
  | 'Ops & System'
  | 'Access Control';

export interface PermissionCatalogEntry {
  key: AdminPermission;
  group: PermissionGroup;
  label: string;
  description: string;
}

export const PERMISSION_CATALOG: PermissionCatalogEntry[] = [
  {
    key: 'overview.view',
    group: 'Overview',
    label: 'View Overview',
    description: 'Access dashboard KPIs, branch coverage, and readiness queues.',
  },
  {
    key: 'subjects.read',
    group: 'Subjects',
    label: 'Read Subjects',
    description: 'View subjects, units, questions, diagrams, PYQs, and revision notes.',
  },
  {
    key: 'subjects.write',
    group: 'Subjects',
    label: 'Write Subjects',
    description: 'Create and edit subjects, questions, diagrams, PYQs, and notes.',
  },
  {
    key: 'subjects.publish',
    group: 'Subjects',
    label: 'Publish Subjects',
    description: 'Change subject publish status (draft, published, archived).',
  },
  {
    key: 'subjects.delete',
    group: 'Subjects',
    label: 'Delete Subjects & Items',
    description: 'Permanently delete subjects, questions, diagrams, PYQs, or solved items.',
  },
  {
    key: 'listings.manage',
    group: 'Listings & Timetable',
    label: 'Manage Listings',
    description: 'Edit homepage and hub featured subject slots.',
  },
  {
    key: 'timetable.manage',
    group: 'Listings & Timetable',
    label: 'Manage Timetable',
    description: 'Create, update, and delete exam timetable entries.',
  },
  {
    key: 'import.run',
    group: 'Import',
    label: 'Run Bulk Import',
    description: 'Dry-run and commit bulk JSON subject payloads.',
  },
  {
    key: 'media.read',
    group: 'Media',
    label: 'View Media Library',
    description: 'Browse uploaded diagrams, scans, and PDF assets.',
  },
  {
    key: 'media.upload',
    group: 'Media',
    label: 'Upload Media',
    description: 'Request presigned uploads, upload files, and update asset status.',
  },
  {
    key: 'media.delete',
    group: 'Media',
    label: 'Delete Media',
    description: 'Permanently delete media assets from storage.',
  },
  {
    key: 'roster.manage',
    group: 'Team Roster',
    label: 'Manage Public Roster',
    description: 'Edit the public /about#team developer cards and portraits.',
  },
  {
    key: 'feedback.read',
    group: 'Feedback',
    label: 'Read Feedback',
    description: 'View student feedback reports and contact submissions.',
  },
  {
    key: 'feedback.manage',
    group: 'Feedback',
    label: 'Triage Feedback',
    description: 'Resolve, dismiss, and add internal notes to feedback items.',
  },
  {
    key: 'feedback.delete',
    group: 'Feedback',
    label: 'Delete Feedback',
    description: 'Permanently delete feedback and contact records.',
  },
  {
    key: 'ops.audit',
    group: 'Ops & System',
    label: 'View Audit Logs',
    description: 'Inspect admin mutation audit history.',
  },
  {
    key: 'ops.revalidate',
    group: 'Ops & System',
    label: 'Trigger Revalidation',
    description: 'Manually trigger frontend ISR cache revalidation.',
  },
  {
    key: 'access.manage',
    group: 'Access Control',
    label: 'Manage Accounts & RBAC',
    description: 'Create/edit login accounts, assign permissions, and reset passwords.',
  },
];

export const ROLE_PERMISSION_PRESETS = {
  founder: [...ALL_ADMIN_PERMISSIONS],
  manager: [
    'overview.view',
    'subjects.read',
    'subjects.write',
    'subjects.publish',
    'listings.manage',
    'timetable.manage',
    'media.read',
    'media.upload',
    'roster.manage',
    'feedback.read',
    'feedback.manage',
  ],
  developer: [
    'overview.view',
    'subjects.read',
    'subjects.write',
    'import.run',
    'media.read',
    'media.upload',
    'feedback.read',
  ],
  editor: ['subjects.read', 'subjects.write', 'media.read', 'media.upload'],
} as const satisfies Record<
  'founder' | 'manager' | 'developer' | 'editor',
  readonly AdminPermission[]
>;

const VALID_PERMISSION_SET = new Set<string>(ADMIN_PERMISSIONS);

export function resolveEffectivePermissions(
  role: 'founder' | 'manager' | 'developer' | 'editor',
  storedPermissions: readonly string[] | null | undefined,
): AdminPermission[] {
  if (role === 'founder') {
    return [...ALL_ADMIN_PERMISSIONS];
  }
  if (!storedPermissions || storedPermissions.length === 0) {
    return [];
  }
  const unique = new Set<AdminPermission>();
  for (const entry of storedPermissions) {
    if (VALID_PERMISSION_SET.has(entry)) {
      unique.add(entry as AdminPermission);
    }
  }
  return Array.from(unique);
}
