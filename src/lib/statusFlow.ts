import { TaskStatus } from '@prisma/client';

export const STATUS_ORDER: TaskStatus[] = [
  'BACKLOG',
  'TASK_BREAKDOWN',
  'TODO',
  'IN_PROGRESS',
  'TESTING_IN_DEVELOPMENT',
  'READY_FOR_STAGING',
  'READY_FOR_TESTING',
  'QA_TESTING',
  'VERIFICATION',
  'COMPLETED',
];

export const ALL_STATUSES: TaskStatus[] = [...STATUS_ORDER, 'REVERTED'];

export const STATUS_LABELS: Record<TaskStatus, string> = {
  BACKLOG: 'Backlog',
  TASK_BREAKDOWN: 'Task Breakdown',
  REVERTED: 'Reverted',
  TODO: 'Todo',
  IN_PROGRESS: 'In Progress',
  TESTING_IN_DEVELOPMENT: 'Testing in Development',
  READY_FOR_STAGING: 'Ready for Staging',
  READY_FOR_TESTING: 'Ready for Testing',
  QA_TESTING: 'QA Testing',
  VERIFICATION: 'Verification',
  COMPLETED: 'Completed',
};

// Column order for the kanban board — mirrors the normal pipeline left to right,
// with Reverted set apart at the end as an exception lane rather than interrupting
// the main flow between Todo and In Progress.
export const BOARD_COLUMNS: TaskStatus[] = [
  'BACKLOG',
  'TASK_BREAKDOWN',
  'TODO',
  'IN_PROGRESS',
  'TESTING_IN_DEVELOPMENT',
  'READY_FOR_STAGING',
  'READY_FOR_TESTING',
  'QA_TESTING',
  'VERIFICATION',
  'COMPLETED',
  'REVERTED',
];

export const STATUS_ACCENTS: Record<TaskStatus, string> = {
  BACKLOG: '#94A3B8',
  TASK_BREAKDOWN: '#8B5CF6',
  REVERTED: '#DC2626',
  TODO: '#64748B',
  IN_PROGRESS: '#2563EB',
  TESTING_IN_DEVELOPMENT: '#DB2777',
  READY_FOR_STAGING: '#0891B2',
  READY_FOR_TESTING: '#0D9488',
  QA_TESTING: '#CA8A04',
  VERIFICATION: '#4D7C0F',
  COMPLETED: '#3DDC97', // aura Mint
};
