// Pure, no server-only imports (no Prisma) — this file is safe to import from client
// components. Keep it that way: anything touching the database belongs in sprints.ts.

export type SprintDeadlineStatus = 'overdue' | 'due-soon' | 'upcoming' | 'not-started';

/** Live-computed deadline badge — this app has no background scheduler, so "notification" for a
 * sprint deadline is this status shown wherever the sprint is rendered, not a day-of push. */
export function getSprintDeadlineStatus(startDate: Date, endDate: Date, now: Date = new Date()): { status: SprintDeadlineStatus; daysRemaining: number } {
  const msPerDay = 1000 * 60 * 60 * 24;
  if (now < startDate) {
    return { status: 'not-started', daysRemaining: Math.ceil((startDate.getTime() - now.getTime()) / msPerDay) };
  }
  const daysRemaining = Math.ceil((endDate.getTime() - now.getTime()) / msPerDay);
  if (daysRemaining < 0) return { status: 'overdue', daysRemaining };
  if (daysRemaining <= 2) return { status: 'due-soon', daysRemaining };
  return { status: 'upcoming', daysRemaining };
}
