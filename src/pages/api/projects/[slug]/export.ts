import type { NextApiRequest, NextApiResponse } from 'next';
import ExcelJS from 'exceljs';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { canAccessProject } from '@/lib/projectAccess';
import { computeTaskStatusDates } from '@/lib/taskStatusDates';
import { STATUS_LABELS, STATUS_ORDER } from '@/lib/statusFlow';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const { slug, from, to } = req.query;
  if (typeof slug !== 'string') {
    return res.status(400).json({ error: 'Invalid project slug' });
  }

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }
  if (!(await canAccessProject(user, project.id))) {
    return res.status(403).json({ error: 'You do not have access to this project' });
  }

  const fromDate = typeof from === 'string' && from ? new Date(`${from}T00:00:00`) : null;
  const toDate = typeof to === 'string' && to ? new Date(`${to}T23:59:59`) : null;

  const tasks = await prisma.task.findMany({
    where: {
      projectId: project.id,
      parentTaskId: null,
      ...(fromDate || toDate
        ? { createdAt: { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) } }
        : {}),
    },
    orderBy: { createdAt: 'asc' },
    include: {
      assignees: { include: { user: true } },
      tags: { include: { tag: true } },
      statusEvents: true,
    },
  });

  const protocol = req.headers['x-forwarded-proto'] || 'http';
  const host = req.headers.host;
  const baseUrl = `${protocol}://${host}`;

  const tasksWithDates = tasks.map((task) => ({ task, dates: computeTaskStatusDates(task.statusEvents) }));

  const workbook = new ExcelJS.Workbook();

  // --- KPI Summary sheet (first tab) ---
  const kpiSheet = workbook.addWorksheet('KPI Summary');
  const rangeLabel = fromDate || toDate ? `${from || '…'} to ${to || '…'}` : 'All time';
  const totalTickets = tasks.length;
  const completedTickets = tasks.filter((t) => t.status === 'COMPLETED').length;
  const openTickets = totalTickets - completedTickets;
  const totalReversions = tasksWithDates.reduce((sum, { dates }) => sum + dates.reversionCount, 0);

  kpiSheet.columns = [
    { header: 'Metric', key: 'metric', width: 28 },
    { header: 'Value', key: 'value', width: 20 },
  ];
  kpiSheet.getRow(1).font = { bold: true };
  kpiSheet.addRows([
    { metric: 'Project', value: project.name },
    { metric: 'Date Range (created)', value: rangeLabel },
    { metric: 'Total Tickets', value: totalTickets },
    { metric: 'Completed', value: completedTickets },
    { metric: 'Open', value: openTickets },
    { metric: 'Reversions', value: totalReversions },
    { metric: '', value: '' },
    { metric: 'Status Breakdown', value: '' },
  ]);
  kpiSheet.getRow(8).font = { bold: true };
  for (const status of STATUS_ORDER) {
    kpiSheet.addRow({ metric: STATUS_LABELS[status], value: tasks.filter((t) => t.status === status).length });
  }

  // --- Per-ticket detail sheet ---
  const sheet = workbook.addWorksheet('Tasks');
  const dateStatuses = STATUS_ORDER.filter((s) => s !== 'COMPLETED');

  sheet.columns = [
    { header: 'Task', key: 'link', width: 40 },
    { header: 'Current Status', key: 'status', width: 20 },
    { header: 'Priority', key: 'priority', width: 12 },
    { header: 'Type', key: 'type', width: 14 },
    { header: 'Created Date', key: 'createdAt', width: 20 },
    ...dateStatuses.map((s) => ({ header: `${STATUS_LABELS[s]} Date`, key: s, width: 22 })),
    { header: 'QA Testing Completion Date', key: 'qaTestingCompletedAt', width: 24 },
    { header: 'Completed Date', key: 'completedAt', width: 20 },
    { header: 'Reversion Count', key: 'reversionCount', width: 16 },
    { header: 'Is Halted', key: 'isHalted', width: 10 },
    { header: 'Assignees', key: 'assignees', width: 28 },
    { header: 'Tags', key: 'tags', width: 24 },
  ];
  sheet.getRow(1).font = { bold: true };

  for (const { task, dates } of tasksWithDates) {
    const row: Record<string, unknown> = {
      link: { text: task.name, hyperlink: `${baseUrl}/projects/${project.slug}/tasks/${task.id}` },
      status: STATUS_LABELS[task.status],
      priority: task.priority,
      type: task.taskType,
      createdAt: task.createdAt,
      qaTestingCompletedAt: dates.qaTestingCompletedAt ?? null,
      completedAt: dates.completedAt ?? null,
      reversionCount: dates.reversionCount,
      isHalted: task.isHalted ? 'Yes' : 'No',
      assignees: task.assignees.map((a) => a.user.name).join(', '),
      tags: task.tags.map((t) => t.tag.name).join(', '),
    };
    for (const s of dateStatuses) {
      row[s] = dates.enteredAt[s] ?? null;
    }
    sheet.addRow(row);
  }

  for (const key of ['createdAt', 'qaTestingCompletedAt', 'completedAt', ...dateStatuses]) {
    sheet.getColumn(key).numFmt = 'yyyy-mm-dd hh:mm';
  }

  const rangeSuffix = fromDate || toDate ? `-${from || 'start'}_to_${to || 'end'}` : '-all';
  const filename = `${project.slug}-tasks${rangeSuffix}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  const buffer = await workbook.xlsx.writeBuffer();
  return res.status(200).send(Buffer.from(buffer));
}
