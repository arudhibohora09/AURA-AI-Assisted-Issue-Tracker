// Pure, no server-only imports — safe for client components.
//
// A sprint hands work along a chain: developers submit to QA, QA hands over to the department,
// and the sprint itself ends. Each hand-off has its own deadline, and people are reminded
// ahead of the ones that concern them.

export type MilestoneKey = 'DEV_SUBMISSION' | 'QA_HANDOVER' | 'SPRINT_END';

export const MILESTONE_LABELS: Record<MilestoneKey, string> = {
  DEV_SUBMISSION: 'Developer submission to QA',
  QA_HANDOVER: 'QA handover to department',
  SPRINT_END: 'Final release date',
};

export const REMINDER_LEAD_OPTIONS = [1, 2, 3, 5, 7];

export type Milestone = { key: MilestoneKey; label: string; date: Date };

export function getSprintMilestones(sprint: { devSubmissionDate: Date | null; qaHandoverDate: Date | null; endDate: Date }): Milestone[] {
  const out: Milestone[] = [];
  if (sprint.devSubmissionDate) out.push({ key: 'DEV_SUBMISSION', label: MILESTONE_LABELS.DEV_SUBMISSION, date: sprint.devSubmissionDate });
  if (sprint.qaHandoverDate) out.push({ key: 'QA_HANDOVER', label: MILESTONE_LABELS.QA_HANDOVER, date: sprint.qaHandoverDate });
  out.push({ key: 'SPRINT_END', label: MILESTONE_LABELS.SPRINT_END, date: sprint.endDate });
  return out;
}

/** Which deadlines matter to someone, by their role on the project. */
export function milestonesForRole(role: 'LEAD' | 'QA' | 'DEVELOPER'): MilestoneKey[] {
  if (role === 'LEAD') return ['DEV_SUBMISSION', 'QA_HANDOVER', 'SPRINT_END'];
  if (role === 'QA') return ['QA_HANDOVER', 'SPRINT_END'];
  return ['DEV_SUBMISSION', 'SPRINT_END'];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Calendar days from `now`'s day to the milestone's day (0 = today, negative = passed).
 * Deadlines come from date pickers and are stored as UTC midnight, so read them as UTC dates. */
export function daysUntil(deadline: Date, now: Date = new Date()): number {
  const target = Date.UTC(deadline.getUTCFullYear(), deadline.getUTCMonth(), deadline.getUTCDate());
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / DAY_MS);
}

export type ReminderPhase = { kind: 'lead'; days: number } | { kind: 'today' };

/** Whether a reminder is due: inside the user's lead window, or on the day itself. */
export function reminderPhase(deadline: Date, leadDays: number, now: Date = new Date()): ReminderPhase | null {
  const days = daysUntil(deadline, now);
  if (days < 0) return null;
  if (days === 0) return { kind: 'today' };
  return days <= leadDays ? { kind: 'lead', days } : null;
}

/** Sprint deadlines alert people this many days before the date, then again on the day itself. */
export const SPRINT_ALERT_DAYS = [5, 3] as const;

export type SprintAlert = { stage: '5d' | '3d' | 'today'; days: number };

/**
 * The alert a sprint deadline is currently due for, or null. The alerts are lazy (no scheduler), so someone
 * who first looks at 2 days out gets the "3 days" one and skips the "5 days" one that has already passed.
 */
export function sprintAlert(deadline: Date, now: Date = new Date()): SprintAlert | null {
  const days = daysUntil(deadline, now);
  if (days < 0) return null;
  if (days === 0) return { stage: 'today', days };
  if (days <= SPRINT_ALERT_DAYS[1]) return { stage: '3d', days };
  if (days <= SPRINT_ALERT_DAYS[0]) return { stage: '5d', days };
  return null;
}

/** Returns an error message, or null when start <= dev <= qa <= end (blank milestones are skipped). */
export function validateMilestones(start: Date, dev: Date | null, qa: Date | null, end: Date): string | null {
  if (end < start) return 'End date must be on or after the start date';
  if (dev && (dev < start || dev > end)) return 'Developer submission deadline must fall within the sprint';
  if (qa && (qa < start || qa > end)) return 'QA handover deadline must fall within the sprint';
  if (dev && qa && qa < dev) return 'QA handover must be on or after the developer submission deadline';
  return null;
}
