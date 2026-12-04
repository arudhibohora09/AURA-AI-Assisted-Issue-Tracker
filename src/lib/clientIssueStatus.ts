import type { TaskStatus } from '@prisma/client';
import { normalizeStages } from '@/lib/statusFlow';

/** Client issues use three simple states instead of the project's full pipeline. */
export type ClientIssueState = 'NOT_FIXED' | 'IN_PROCESS' | 'FIXED';

export const CLIENT_ISSUE_LABELS: Record<ClientIssueState, string> = { NOT_FIXED: 'Not fixed', IN_PROCESS: 'In process', FIXED: 'Fixed' };

/** The ticket status each state sets, using only stages the project actually has. */
export function clientIssueOptions(projectStages: readonly string[] | null | undefined): { state: ClientIssueState; label: string; status: TaskStatus }[] {
  const stages = normalizeStages(projectStages);
  const notFixed: TaskStatus = stages.includes('TODO') ? 'TODO' : stages[0];
  const inProcess: TaskStatus | null = stages.includes('IN_PROGRESS') ? 'IN_PROGRESS' : stages.find((s) => s !== notFixed && s !== 'COMPLETED' && s !== 'REVERTED') ?? null;
  const options: { state: ClientIssueState; label: string; status: TaskStatus }[] = [{ state: 'NOT_FIXED', label: CLIENT_ISSUE_LABELS.NOT_FIXED, status: notFixed }];
  if (inProcess) options.push({ state: 'IN_PROCESS', label: CLIENT_ISSUE_LABELS.IN_PROCESS, status: inProcess });
  options.push({ state: 'FIXED', label: CLIENT_ISSUE_LABELS.FIXED, status: 'COMPLETED' });
  return options;
}

const UNSTARTED = new Set<string>(['BACKLOG', 'TASK_BREAKDOWN', 'TODO']);

/** Which of the three states a ticket's current status falls into. */
export function clientIssueState(status: string): ClientIssueState {
  if (status === 'COMPLETED') return 'FIXED';
  return UNSTARTED.has(status) ? 'NOT_FIXED' : 'IN_PROCESS';
}
