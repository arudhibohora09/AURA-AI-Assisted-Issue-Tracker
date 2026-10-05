import { prisma } from '@/lib/prisma';
import { computeTaskStatusDates } from '@/lib/taskStatusDates';

/** Ticket types that count as "bugs" for resolution-time reporting (client concerns are triaged like bugs). */
export const BUG_TASK_TYPES = new Set(['BUG_FIXES', 'CLIENT_CONCERN', 'ISSUE']);

export type ProjectAnalyticsRow = {
  id: string;
  name: string;
  slug: string;
  total: number;
  completed: number;
  reverted: number;
  inProgress: number;
  avgBugResolutionDays: number | null;
};

export type BugResolutionRow = {
  taskId: string;
  projectName: string;
  projectSlug: string;
  name: string;
  taskType: string;
  reportedAt: Date;
  verifiedAt: Date;
  durationHours: number;
};

/**
 * Per-project ticket outcome counts (every ticket counted once, by CURRENT status) and the
 * bug-resolution-time rows they're derived from — shared by the Dashboard, Project Report,
 * and QA insight AI endpoint so the three never drift out of sync on what "success" means.
 */
export async function getProjectAnalyticsData(): Promise<{
  projectAnalytics: ProjectAnalyticsRow[];
  bugRows: BugResolutionRow[];
}> {
  const [projects, allTasks] = await Promise.all([
    prisma.project.findMany({ select: { id: true, name: true, slug: true } }),
    prisma.task.findMany({
      where: { parentTaskId: null },
      select: {
        id: true,
        name: true,
        taskType: true,
        status: true,
        projectId: true,
        createdAt: true,
        statusEvents: { select: { fromStatus: true, toStatus: true, changedAt: true } },
      },
    }),
  ]);

  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const withDates = allTasks.map((t) => ({ task: t, dates: computeTaskStatusDates(t.statusEvents) }));

  const byProjectId = new Map<string, typeof withDates>();
  for (const entry of withDates) {
    const list = byProjectId.get(entry.task.projectId) ?? [];
    list.push(entry);
    byProjectId.set(entry.task.projectId, list);
  }

  const bugRows: BugResolutionRow[] = [];
  for (const { task, dates } of withDates) {
    if (!BUG_TASK_TYPES.has(task.taskType)) continue;
    const verifiedAt = dates.enteredAt.VERIFICATION;
    if (!verifiedAt) continue;
    const project = projectMap.get(task.projectId);
    if (!project) continue;
    bugRows.push({
      taskId: task.id,
      projectName: project.name,
      projectSlug: project.slug,
      name: task.name,
      taskType: task.taskType,
      reportedAt: task.createdAt,
      verifiedAt,
      durationHours: (verifiedAt.getTime() - task.createdAt.getTime()) / (1000 * 60 * 60),
    });
  }
  bugRows.sort((a, b) => b.verifiedAt.getTime() - a.verifiedAt.getTime());

  const projectAnalytics: ProjectAnalyticsRow[] = projects
    .map((project) => {
      const entries = byProjectId.get(project.id) ?? [];
      const total = entries.length;
      // Every ticket counts as exactly one of Completed / Reverted / Active (by its
      // CURRENT status) so these three always add up to the total — a ticket that was
      // reverted in the past but has since moved on doesn't get double-counted here.
      const completed = entries.filter((e) => e.task.status === 'COMPLETED').length;
      const reverted = entries.filter((e) => e.task.status === 'REVERTED').length;
      const inProgress = entries.filter((e) => e.task.status !== 'COMPLETED' && e.task.status !== 'REVERTED').length;
      const projectBugs = bugRows.filter((b) => b.projectSlug === project.slug);
      const avgBugResolutionDays =
        projectBugs.length > 0 ? projectBugs.reduce((sum, b) => sum + b.durationHours, 0) / projectBugs.length / 24 : null;
      return { id: project.id, name: project.name, slug: project.slug, total, completed, reverted, inProgress, avgBugResolutionDays };
    })
    .sort((a, b) => b.total - a.total);

  return { projectAnalytics, bugRows };
}

export function monthRange(year: number, monthIndex0: number): { start: Date; end: Date } {
  return { start: new Date(year, monthIndex0, 1), end: new Date(year, monthIndex0 + 1, 1) };
}

export type PeriodStats = {
  completed: number;
  reverted: number;
  successRate: number | null;
  avgBugResolutionDays: number | null;
};

/** Completed/reverted counts and avg bug-resolution time for tickets whose outcome landed in [start, end). */
export async function getPeriodStats(range: { start: Date; end: Date }, bugRows: BugResolutionRow[]): Promise<PeriodStats> {
  const [completed, reverted] = await Promise.all([
    prisma.taskStatusEvent.count({
      where: { toStatus: 'COMPLETED', changedAt: { gte: range.start, lt: range.end }, task: { parentTaskId: null } },
    }),
    prisma.taskStatusEvent.count({
      where: { toStatus: 'REVERTED', changedAt: { gte: range.start, lt: range.end }, task: { parentTaskId: null } },
    }),
  ]);

  const bugsInRange = bugRows.filter((b) => b.verifiedAt >= range.start && b.verifiedAt < range.end);
  const avgBugResolutionDays =
    bugsInRange.length > 0 ? bugsInRange.reduce((sum, b) => sum + b.durationHours, 0) / bugsInRange.length / 24 : null;

  return {
    completed,
    reverted,
    successRate: completed + reverted > 0 ? (completed / (completed + reverted)) * 100 : null,
    avgBugResolutionDays,
  };
}
