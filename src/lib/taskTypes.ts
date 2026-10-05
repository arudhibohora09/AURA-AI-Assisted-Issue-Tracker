// Pure, no server-only imports — safe to use from client components.

export type WorkItemType = 'FEATURE' | 'STORY' | 'EPIC' | 'IMPROVEMENT' | 'CHANGE_REQUEST' | 'ISSUE' | 'BUG_FIXES' | 'MISCELLANEOUS' | 'CLIENT_CONCERN';

/** Order shown in type pickers: planned work first, bugs after. */
export const TASK_TYPES: WorkItemType[] = ['STORY', 'FEATURE', 'IMPROVEMENT', 'EPIC', 'CHANGE_REQUEST', 'BUG_FIXES', 'ISSUE', 'MISCELLANEOUS', 'CLIENT_CONCERN'];

export const TYPE_LABELS: Record<WorkItemType, string> = {
  FEATURE: 'Feature',
  STORY: 'Story',
  EPIC: 'Epic',
  IMPROVEMENT: 'Improvement',
  CHANGE_REQUEST: 'Change Request',
  ISSUE: 'Issue',
  BUG_FIXES: 'Bug Fix',
  MISCELLANEOUS: 'Misc',
  CLIENT_CONCERN: 'Client Concern',
};

export const TYPE_COLORS: Record<WorkItemType, string> = {
  FEATURE: '#1E2340',
  STORY: '#15803D',
  EPIC: '#7E22CE',
  IMPROVEMENT: '#0F766E',
  CHANGE_REQUEST: '#BE185D',
  ISSUE: '#B91C1C',
  BUG_FIXES: '#B45309',
  MISCELLANEOUS: '#6B7280',
  CLIENT_CONCERN: '#0369A1',
};

export function isBugType(type: string): boolean {
  return type === 'BUG_FIXES' || type === 'CLIENT_CONCERN' || type === 'ISSUE';
}
