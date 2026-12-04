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

/** Ready-made stage sets offered when creating a project; the user can still tweak them. */
export const STAGE_PRESETS: { key: string; label: string; stages: TaskStatus[] }[] = [
  { key: 'full', label: 'Full development', stages: [...BOARD_COLUMNS] },
  { key: 'simple', label: 'Simple (Todo → Done)', stages: ['TODO', 'IN_PROGRESS', 'COMPLETED'] },
];

/** Normalizes a project's stored stages to valid statuses in board order (all of them if empty). */
export function normalizeStages(stages: readonly string[] | null | undefined): TaskStatus[] {
  const picked = BOARD_COLUMNS.filter((s) => stages?.includes(s));
  return picked.length ? picked : [...BOARD_COLUMNS];
}

/** Statuses that count as "done" for a sprint ending at endStage: that stage and every later pipeline stage. */
export function sprintDoneStatuses(endStage: TaskStatus | string | null | undefined): TaskStatus[] {
  const i = STATUS_ORDER.indexOf((endStage ?? 'COMPLETED') as TaskStatus);
  return STATUS_ORDER.slice(i === -1 ? STATUS_ORDER.length - 1 : i);
}

/** A sprint's stages: its own pick, limited to the project's stages (all of the project's if none). */
export function sprintStages(picked: readonly string[] | null | undefined, projectStages: readonly string[] | null | undefined): TaskStatus[] {
  const project = normalizeStages(projectStages);
  const mine = project.filter((s) => picked?.includes(s));
  return mine.length ? mine : project;
}
