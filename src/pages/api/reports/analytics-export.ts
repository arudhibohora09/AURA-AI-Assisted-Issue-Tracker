import type { NextApiRequest, NextApiResponse } from 'next';
import ExcelJS from 'exceljs';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { computeTaskStatusDates } from '@/lib/taskStatusDates';

const BUG_TASK_TYPES = new Set(['BUG_FIXES', 'CLIENT_CONCERN', 'ISSUE']);

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const [projects, tasks] = await Promise.all([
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
  const withDates = tasks.map((t) => ({ task: t, dates: computeTaskStatusDates(t.statusEvents) }));

  const byProjectId = new Map<string, typeof withDates>();
  for (const entry of withDates) {
    const list = byProjectId.get(entry.task.projectId) ?? [];
    list.push(entry);
    byProjectId.set(entry.task.projectId, list);
  }

  type BugRow = {
    projectName: string;
    name: string;
    taskType: string;
    reportedAt: Date;
    verifiedAt: Date;
    durationHours: number;
  };
  const bugRows: BugRow[] = [];
  for (const { task, dates } of withDates) {
    if (!BUG_TASK_TYPES.has(task.taskType)) continue;
    const verifiedAt = dates.enteredAt.VERIFICATION;
    if (!verifiedAt) continue;
    const project = projectMap.get(task.projectId);
    if (!project) continue;
    bugRows.push({
      projectName: project.name,
      name: task.name,
      taskType: task.taskType,
      reportedAt: task.createdAt,
      verifiedAt,
      durationHours: (verifiedAt.getTime() - task.createdAt.getTime()) / (1000 * 60 * 60),
    });
  }
  bugRows.sort((a, b) => b.verifiedAt.getTime() - a.verifiedAt.getTime());

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'COMPLETED').length;
  const totalReversions = withDates.reduce((sum, { dates }) => sum + dates.reversionCount, 0);
  const overallAvgBugResolutionDays =
    bugRows.length > 0 ? bugRows.reduce((sum, b) => sum + b.durationHours, 0) / bugRows.length / 24 : null;

  const workbook = new ExcelJS.Workbook();

  // --- Overview sheet ---
  const overviewSheet = workbook.addWorksheet('Overview');
  overviewSheet.columns = [
    { header: 'Metric', key: 'metric', width: 30 },
    { header: 'Value', key: 'value', width: 20 },
  ];
  overviewSheet.getRow(1).font = { bold: true };
  overviewSheet.addRows([
    { metric: 'Generated', value: new Date() },
    { metric: 'Total Projects', value: projects.length },
    { metric: 'Total Tickets', value: totalTasks },
    { metric: 'Completed', value: completedTasks },
    { metric: 'Open', value: totalTasks - completedTasks },
    { metric: 'Reversions', value: totalReversions },
    { metric: 'Avg Bug Resolution (days)', value: overallAvgBugResolutionDays !== null ? Number(overallAvgBugResolutionDays.toFixed(2)) : 'n/a' },
  ]);
  overviewSheet.getColumn('value').numFmt = 'General';
  overviewSheet.getCell('B2').numFmt = 'yyyy-mm-dd hh:mm';

  // --- Projects sheet ---
  const projectsSheet = workbook.addWorksheet('Projects');
  projectsSheet.columns = [
    { header: 'Project', key: 'name', width: 28 },
    { header: 'Total Tickets', key: 'total', width: 14 },
    { header: 'Success (Completed)', key: 'completed', width: 20 },
    { header: 'Failure (Reversions)', key: 'reverted', width: 20 },
    { header: 'In Progress', key: 'inProgress', width: 14 },
    { header: 'Avg Bug Resolution (days)', key: 'avgBugDays', width: 24 },
  ];
  projectsSheet.getRow(1).font = { bold: true };
  for (const project of projects) {
    const entries = byProjectId.get(project.id) ?? [];
    const total = entries.length;
    // Bucketed by current status so Success + Failure + In Progress always equal Total
    // (a ticket reverted in the past but since moved on isn't double-counted here).
    const completed = entries.filter((e) => e.task.status === 'COMPLETED').length;
    const reverted = entries.filter((e) => e.task.status === 'REVERTED').length;
    const inProgress = entries.filter((e) => e.task.status !== 'COMPLETED' && e.task.status !== 'REVERTED').length;
    const projectBugs = bugRows.filter((b) => b.projectName === project.name);
    const avgBugDays = projectBugs.length > 0 ? projectBugs.reduce((sum, b) => sum + b.durationHours, 0) / projectBugs.length / 24 : null;
    projectsSheet.addRow({
      name: project.name,
      total,
      completed,
      reverted,
      inProgress,
      avgBugDays: avgBugDays !== null ? Number(avgBugDays.toFixed(2)) : 'n/a',
    });
  }

  // --- Bugs sheet: every bug that has passed verification, reported -> verified duration ---
  const bugsSheet = workbook.addWorksheet('Bugs');
  bugsSheet.columns = [
    { header: 'Bug', key: 'name', width: 40 },
    { header: 'Project', key: 'project', width: 24 },
    { header: 'Type', key: 'type', width: 16 },
    { header: 'Reported', key: 'reportedAt', width: 20 },
    { header: 'Verified', key: 'verifiedAt', width: 20 },
    { header: 'Duration (hours)', key: 'durationHours', width: 16 },
    { header: 'Duration (days)', key: 'durationDays', width: 16 },
  ];
  bugsSheet.getRow(1).font = { bold: true };
  for (const b of bugRows) {
    bugsSheet.addRow({
      name: b.name,
      project: b.projectName,
      type: b.taskType,
      reportedAt: b.reportedAt,
      verifiedAt: b.verifiedAt,
      durationHours: Number(b.durationHours.toFixed(1)),
      durationDays: Number((b.durationHours / 24).toFixed(2)),
    });
  }
  bugsSheet.getColumn('reportedAt').numFmt = 'yyyy-mm-dd hh:mm';
  bugsSheet.getColumn('verifiedAt').numFmt = 'yyyy-mm-dd hh:mm';

  const filename = `analytics-${new Date().toISOString().slice(0, 10)}.xlsx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  const buffer = await workbook.xlsx.writeBuffer();
  return res.status(200).send(Buffer.from(buffer));
}
