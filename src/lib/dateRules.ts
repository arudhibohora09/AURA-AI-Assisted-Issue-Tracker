// Pure date checks shared by the API routes. Dates compare by calendar day (YYYY-MM-DD), so a
// deadline on the last day of a range is allowed whatever time of day it was stored at.

export const dayKey = (d: Date): string => d.toISOString().slice(0, 10);

const label = (d: Date): string => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Older projects may have no dates; a missing bound simply isn't checked. */
type Range = { startDate: Date | null; endDate: Date | null };

/** Today's calendar day as the date pickers store it (UTC midnight of the local date). */
export function todayKey(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().slice(0, 10);
}

export function validateWithinProject(what: string, date: Date, project: Range): string | null {
  if (project.startDate && dayKey(date) < dayKey(project.startDate)) return `${what} is before the project starts (${label(project.startDate)})`;
  if (project.endDate && dayKey(date) > dayKey(project.endDate)) return `${what} is after the project ends (${label(project.endDate)})`;
  return null;
}

export function validateTicketDeadline(input: {
  deadline: Date;
  project: Range;
  sprintEnd?: Date | null;
  parentDeadline?: Date | null;
  /** Only new or changed deadlines are held to "not in the past", so old tickets stay editable. */
  checkPast: boolean;
}): string | null {
  const { deadline, project, sprintEnd, parentDeadline, checkPast } = input;
  if (checkPast && dayKey(deadline) < todayKey()) return 'The deadline cannot be in the past';
  const inProject = validateWithinProject('The deadline', deadline, project);
  if (inProject) return inProject;
  if (sprintEnd && dayKey(deadline) > dayKey(sprintEnd)) return `The deadline is after the sprint's final release date (${label(sprintEnd)})`;
  if (parentDeadline && dayKey(deadline) > dayKey(parentDeadline)) return `A sub task cannot be due after its parent ticket (${label(parentDeadline)})`;
  return null;
}

export function validateSprintInProject(start: Date, end: Date, project: Range): string | null {
  return validateWithinProject('The sprint start', start, project) ?? validateWithinProject('The sprint end', end, project);
}

export { label as formatDay };
