import type { NextApiRequest, NextApiResponse } from 'next';
import ExcelJS from 'exceljs';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { IMPORT_HEADERS, VALID_TYPES, VALID_PRIORITIES, VALID_RISK_LEVELS } from '@/lib/taskImport';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const { slug, sprintId } = req.query;
  if (typeof slug !== 'string' || typeof sprintId !== 'string') {
    return res.status(400).json({ error: 'Invalid request' });
  }

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }
  const sprint = await prisma.sprint.findFirst({ where: { id: sprintId, projectId: project.id } });
  if (!sprint) {
    return res.status(404).json({ error: 'Sprint not found' });
  }

  const members = await prisma.user.findMany({ where: { isActive: true, role: { not: 'CLIENT' } }, orderBy: { name: 'asc' } });

  const workbook = new ExcelJS.Workbook();

  const sheet = workbook.addWorksheet('Work items');
  sheet.columns = IMPORT_HEADERS.map((header) => ({ header, key: header, width: header === 'Description' ? 40 : 20 }));
  sheet.getRow(1).font = { bold: true };
  sheet.addRow({
    Title: 'Example: Let customers export their invoices as PDF',
    Description: 'As a customer I can download any invoice as a PDF from the billing page.',
    Type: 'STORY',
    Priority: 'NORMAL',
    'Severity (bugs only)': '',
    'Deadline (YYYY-MM-DD)': '',
    Assignees: members[0]?.email ?? '',
    'Story Points': 5,
  });

  const refSheet = workbook.addWorksheet('Reference');
  refSheet.columns = [
    { header: 'Type', key: 'type', width: 18 },
    { header: 'Priority', key: 'priority', width: 18 },
    { header: 'Severity', key: 'severity', width: 18 },
    { header: 'Team member (name or email)', key: 'member', width: 32 },
  ];
  refSheet.getRow(1).font = { bold: true };
  const maxRows = Math.max(VALID_TYPES.length, VALID_PRIORITIES.length, VALID_RISK_LEVELS.length, members.length);
  for (let i = 0; i < maxRows; i++) {
    refSheet.addRow({
      type: VALID_TYPES[i] ?? '',
      priority: VALID_PRIORITIES[i] ?? '',
      severity: VALID_RISK_LEVELS[i] ?? '',
      member: members[i] ? `${members[i].name} <${members[i].email}>` : '',
    });
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${project.slug}-${sprint.name.replace(/\s+/g, '-')}-import-template.xlsx"`);
  const buffer = await workbook.xlsx.writeBuffer();
  return res.status(200).send(Buffer.from(buffer));
}
