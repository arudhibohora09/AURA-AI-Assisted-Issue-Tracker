// Pure, no server-only imports: safe to use from client components.

export type ConcernStatusKey = 'NEW' | 'FORWARDED' | 'RESOLVED' | 'DECLINED';

/** What a client reads on their concern. Developer stages are collapsed into plain words. */
export type ClientProgress = { label: string; tone: 'wait' | 'work' | 'test' | 'done' | 'closed' };

const WITH_TEAM = new Set(['BACKLOG', 'TASK_BREAKDOWN', 'TODO']);
const BEING_FIXED = new Set(['IN_PROGRESS', 'TESTING_IN_DEVELOPMENT', 'READY_FOR_STAGING', 'REVERTED']);
const BEING_TESTED = new Set(['READY_FOR_TESTING', 'QA_TESTING', 'VERIFICATION']);

export function clientProgress(status: ConcernStatusKey, taskStatus: string | null): ClientProgress {
  if (status === 'NEW') return { label: 'Received', tone: 'wait' };
  if (status === 'DECLINED') return { label: 'Closed', tone: 'closed' };
  if (taskStatus === 'COMPLETED') return { label: 'Fixed', tone: 'done' };
  if (status === 'RESOLVED') return { label: 'Resolved', tone: 'done' };
  if (taskStatus && BEING_TESTED.has(taskStatus)) return { label: 'Being tested', tone: 'test' };
  if (taskStatus && BEING_FIXED.has(taskStatus)) return { label: 'Being fixed', tone: 'work' };
  if (taskStatus && WITH_TEAM.has(taskStatus)) return { label: 'With our team', tone: 'wait' };
  return { label: 'With our team', tone: 'wait' };
}

export const PROGRESS_COLORS: Record<ClientProgress['tone'], { bg: string; fg: string }> = {
  wait: { bg: '#F3F4F6', fg: '#4B5563' },
  work: { bg: '#E0E7FF', fg: '#3730A3' },
  test: { bg: '#FEF3C7', fg: '#92400E' },
  done: { bg: '#DCFCE7', fg: '#166534' },
  closed: { bg: '#F3F4F6', fg: '#6B7280' },
};
