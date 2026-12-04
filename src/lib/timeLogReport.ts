import { prisma } from '@/lib/prisma';
import { dayKey, dayStatus, WORKDAY_MINUTES, type DayStatus, type TimeLogDay, type TimeLogPerson, type TimeLogReport } from '@/lib/timeLogTypes';

/** Minutes a person has already logged today (all projects). Time is only ever logged for the present day. */
export async function minutesLoggedToday(userId: string, now = new Date()): Promise<number> {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start.getTime() + 86_400_000);
  const sum = await prisma.timeLogEntry.aggregate({ where: { userId, loggedAt: { gte: start, lt: end } }, _sum: { minutes: true } });
  return sum._sum.minutes ?? 0;
}

/** Time logged per person per day (and per project) in [start, end), checked against the 480-minute workday. */
/** Only administrators may see everyone's time log; everybody else sees their own. */
export const canSeeAllTimeLogs = (role: string) => role === 'ADMIN';

export async function getTimeLogReport(start: Date, end: Date, projectId: string | null, userId: string | null = null): Promise<TimeLogReport> {
  const logs = await prisma.timeLogEntry.findMany({
    where: { loggedAt: { gte: start, lt: end }, user: { role: { not: 'CLIENT' } }, ...(userId ? { userId } : {}) },
    select: { minutes: true, loggedAt: true, user: { select: { id: true, name: true } }, task: { select: { projectId: true, project: { select: { name: true } } } } },
    orderBy: { loggedAt: 'desc' },
  });

  // A person's day total always counts ALL their projects (the 480 minutes are shared between them);
  // the project filter only narrows which projects are listed in the breakdown and totals by project.
  const dayMap = new Map<string, TimeLogDay>();
  const byProject = new Map<string, number>();
  for (const l of logs) {
    const date = dayKey(l.loggedAt);
    const key = `${date}|${l.user.id}`;
    const day = dayMap.get(key) ?? { date, userId: l.user.id, userName: l.user.name, total: 0, gap: 0, status: 'under' as DayStatus, byProject: [] };
    day.total += l.minutes;
    const entry = day.byProject.find((p) => p.project === l.task.project.name);
    if (entry) entry.minutes += l.minutes;
    else day.byProject.push({ project: l.task.project.name, minutes: l.minutes });
    dayMap.set(key, day);
    if (!projectId || l.task.projectId === projectId) byProject.set(l.task.project.name, (byProject.get(l.task.project.name) ?? 0) + l.minutes);
  }

  let days = [...dayMap.values()].map((d) => ({ ...d, gap: WORKDAY_MINUTES - d.total, status: dayStatus(d.total), byProject: d.byProject.sort((a, b) => b.minutes - a.minutes) }));
  if (projectId) {
    const name = (await prisma.project.findUnique({ where: { id: projectId }, select: { name: true } }))?.name;
    days = days.filter((d) => d.byProject.some((p) => p.project === name));
  }
  days.sort((a, b) => (a.date === b.date ? a.userName.localeCompare(b.userName) : b.date.localeCompare(a.date)));

  const peopleMap = new Map<string, TimeLogPerson>();
  for (const d of days) {
    const p = peopleMap.get(d.userId) ?? { userId: d.userId, userName: d.userName, days: 0, totalMinutes: 0, avgPerDay: 0, complete: 0, under: 0, over: 0, byProject: [] };
    p.days++;
    p.totalMinutes += d.total;
    p[d.status]++;
    for (const bp of d.byProject) {
      const e = p.byProject.find((x) => x.project === bp.project);
      if (e) e.minutes += bp.minutes;
      else p.byProject.push({ ...bp });
    }
    peopleMap.set(d.userId, p);
  }
  const people = [...peopleMap.values()].map((p) => ({ ...p, avgPerDay: p.days ? p.totalMinutes / p.days : 0, byProject: p.byProject.sort((a, b) => b.minutes - a.minutes) })).sort((a, b) => b.totalMinutes - a.totalMinutes);

  return { days, people, byProject: [...byProject.entries()].map(([project, minutes]) => ({ project, minutes })).sort((a, b) => b.minutes - a.minutes) };
}

export type TimeLogDetailRow = {
  taskId: string;
  projectSlug: string;
  projectName: string;
  taskKey: string;
  taskName: string;
  status: string;
  minutes: number;
  entries: number;
};

/** One row per ticket with the minutes logged on it in [start, end), optionally for one project and/or person. */
export async function getTimeLogDetails(opts: { start: Date; end: Date; projectId: string | null; userId: string | null }): Promise<{ rows: TimeLogDetailRow[]; total: number }> {
  const logs = await prisma.timeLogEntry.findMany({
    where: {
      loggedAt: { gte: opts.start, lt: opts.end },
      user: { role: { not: 'CLIENT' } },
      ...(opts.userId ? { userId: opts.userId } : {}),
      ...(opts.projectId ? { task: { projectId: opts.projectId } } : {}),
    },
    select: { minutes: true, task: { select: { id: true, number: true, name: true, status: true, project: { select: { name: true, slug: true, keyPrefix: true } } } } },
  });
  const map = new Map<string, TimeLogDetailRow>();
  for (const l of logs) {
    const t = l.task;
    const row = map.get(t.id) ?? { taskId: t.id, projectSlug: t.project.slug, projectName: t.project.name, taskKey: t.project.keyPrefix ? `${t.project.keyPrefix}-${t.number}` : `#${t.number}`, taskName: t.name, status: t.status, minutes: 0, entries: 0 };
    row.minutes += l.minutes;
    row.entries++;
    map.set(t.id, row);
  }
  const rows = [...map.values()].sort((a, b) => a.projectName.localeCompare(b.projectName) || b.minutes - a.minutes);
  return { rows, total: rows.reduce((s, r) => s + r.minutes, 0) };
}

const DAY_MS = 86_400_000;

/** Reads the Time Log page / export filter from a query string; From defaults to 7 days ago and To to today. */
export function parseTimeLogFilter(query: Record<string, string | string[] | undefined>, now = new Date()) {
  const one = (k: string) => (typeof query[k] === 'string' ? (query[k] as string) : '');
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const from = /^\d{4}-\d{2}-\d{2}$/.test(one('from')) ? one('from') : dayKey(new Date(today.getTime() - 6 * DAY_MS));
  const to = /^\d{4}-\d{2}-\d{2}$/.test(one('to')) ? one('to') : dayKey(today);
  const start = new Date(`${from}T00:00:00`);
  const end = new Date(new Date(`${to}T00:00:00`).getTime() + DAY_MS);
  return { from, to, start, end, projectId: one('project') || null, userId: one('assignee') || null, valid: end > start };
}
