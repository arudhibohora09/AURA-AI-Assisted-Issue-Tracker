import type { NextApiRequest, NextApiResponse } from 'next';
import ExcelJS from 'exceljs';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { canSeeAllTimeLogs, getTimeLogDetails, parseTimeLogFilter } from '@/lib/timeLogReport';
import { STATUS_LABELS } from '@/lib/statusFlow';

/** GET /api/timelog/export?project=&assignee=&from=YYYY-MM-DD&to=YYYY-MM-DD - the Time Log Details table as Excel. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isStaff(user.role)) return res.status(403).json({ error: 'Not available for business accounts' });

  const f = parseTimeLogFilter(req.query);
  if (!f.valid) return res.status(400).json({ error: '"From" must be before "To"' });
  // Administrators can export anyone's (or everyone's) time log; everybody else only their own.
  const userId = canSeeAllTimeLogs(user.role) ? f.userId : user.id;
  const { rows, total } = await getTimeLogDetails({ start: f.start, end: f.end, projectId: f.projectId, userId });

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Time Log Details', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'SN', key: 'sn', width: 6 },
    { header: 'Project', key: 'project', width: 28 },
    { header: 'Key', key: 'key', width: 12 },
    { header: 'Task', key: 'task', width: 60 },
    { header: 'TimeLog [Minutes]', key: 'minutes', width: 18 },
    { header: 'Entries', key: 'entries', width: 9 },
    { header: 'Status', key: 'status', width: 22 },
  ];
  ws.getRow(1).font = { bold: true };
  rows.forEach((r, i) => ws.addRow({ sn: i + 1, project: r.projectName, key: r.taskKey, task: r.taskName, minutes: r.minutes, entries: r.entries, status: STATUS_LABELS[r.status as keyof typeof STATUS_LABELS] ?? r.status }));
  const totalRow = ws.addRow({ task: `Total Time (${f.from} to ${f.to})`, minutes: total });
  totalRow.font = { bold: true };

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="aura-time-log-${f.from}-to-${f.to}.xlsx"`);
  return res.status(200).send(Buffer.from(await wb.xlsx.writeBuffer()));
}
