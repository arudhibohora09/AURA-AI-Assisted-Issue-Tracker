import type { NextApiRequest, NextApiResponse } from 'next';
import { unlink } from 'fs/promises';
import formidable from 'formidable';
import ExcelJS from 'exceljs';
import { TaskPriority, TaskType, RiskLevel } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { isBugType } from '@/lib/taskTypes';
import { notifyUsers } from '@/lib/notify';
import { VALID_TYPES, VALID_PRIORITIES, VALID_RISK_LEVELS, splitAssigneeTokens } from '@/lib/taskImport';

export const config = {
  api: { bodyParser: false },
};

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

type CreatedRow = { rowNumber: number; id: string; name: string; warnings: string[] };
type SkippedRow = { rowNumber: number; reason: string };

function cellToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object' && 'text' in value) return String((value as { text: unknown }).text ?? '');
  if (typeof value === 'object' && 'richText' in value) {
    return (value as { richText: { text: string }[] }).richText.map((r) => r.text).join('');
  }
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

function cellToDate(value: ExcelJS.CellValue): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  const str = cellToString(value);
  if (!str) return null;
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { slug, sprintId } = req.query;
  if (typeof slug !== 'string' || typeof sprintId !== 'string') {
    return res.status(400).json({ error: 'Invalid request' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (!isStaff(user.role)) {
    return res.status(403).json({ error: 'Not available for business accounts' });
  }

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }

  const sprint = await prisma.sprint.findFirst({ where: { id: sprintId, projectId: project.id } });
  if (!sprint) {
    return res.status(404).json({ error: 'Sprint not found' });
  }

  const form = formidable({ maxFileSize: MAX_IMPORT_BYTES });
  let files: formidable.Files;
  try {
    [, files] = await form.parse(req);
  } catch {
    return res.status(400).json({ error: 'Upload failed — file may be too large (10MB max)' });
  }

  const uploaded = files.file?.[0];
  if (!uploaded) {
    return res.status(400).json({ error: 'No file uploaded — attach an .xlsx file under the "file" field' });
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.readFile(uploaded.filepath);
  } catch {
    return res.status(400).json({ error: 'Could not read that file — make sure it is a valid .xlsx spreadsheet' });
  } finally {
    await unlink(uploaded.filepath).catch(() => {});
  }

  const sheet = workbook.worksheets[0];
  if (!sheet) {
    return res.status(400).json({ error: 'The spreadsheet has no sheets' });
  }

  const activeUsers = await prisma.user.findMany({ where: { isActive: true, role: { not: 'CLIENT' } } });
  const byEmail = new Map(activeUsers.map((u) => [u.email.toLowerCase(), u]));
  const byName = new Map(activeUsers.map((u) => [u.name.toLowerCase(), u]));

  const created: CreatedRow[] = [];
  const skipped: SkippedRow[] = [];

  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    if (row.cellCount === 0 || row.values === undefined || (Array.isArray(row.values) && row.values.every((v) => !v))) {
      continue;
    }

    const title = cellToString(row.getCell(1).value);
    if (!title) {
      continue; // blank title on an otherwise-touched row — treat as a spacer row, not an error
    }

    const descriptionRaw = cellToString(row.getCell(2).value);
    const description = descriptionRaw || title;

    const typeRaw = cellToString(row.getCell(3).value).toUpperCase();
    const taskType = (VALID_TYPES.includes(typeRaw) ? typeRaw : 'STORY') as TaskType;

    const priorityRaw = cellToString(row.getCell(4).value).toUpperCase();
    const priority = (VALID_PRIORITIES.includes(priorityRaw) ? priorityRaw : 'NORMAL') as TaskPriority;

    const riskRaw = cellToString(row.getCell(5).value).toUpperCase();
    const riskLevel = isBugType(taskType) && VALID_RISK_LEVELS.includes(riskRaw) ? (riskRaw as RiskLevel) : null;

    const deadline = cellToDate(row.getCell(6).value);

    const pointsRaw = cellToString(row.getCell(8).value);
    const parsedPoints = pointsRaw ? Number(pointsRaw) : null;
    const storyPoints = parsedPoints !== null && Number.isInteger(parsedPoints) && parsedPoints >= 0 && parsedPoints <= 1000 ? parsedPoints : null;

    const assigneeTokens = splitAssigneeTokens(cellToString(row.getCell(7).value));
    const warnings: string[] = [];
    if (pointsRaw && storyPoints === null) warnings.push(`Story points "${pointsRaw}" is not a whole number — left blank`);
    const assigneeIds: string[] = [];
    for (const token of assigneeTokens) {
      const match = byEmail.get(token.toLowerCase()) ?? byName.get(token.toLowerCase());
      if (match) {
        if (!assigneeIds.includes(match.id)) assigneeIds.push(match.id);
      } else {
        warnings.push(`No matching user for assignee "${token}"`);
      }
    }

    try {
      const task = await prisma.task.create({
        data: {
          projectId: project.id,
          sprintId: sprint.id,
          name: title,
          description,
          taskType,
          priority,
          riskLevel: riskLevel ?? undefined,
          storyPoints,
          deadline,
          status: 'BACKLOG',
          createdById: user.id,
          assignees: { create: assigneeIds.map((userId) => ({ userId })) },
          statusEvents: { create: { fromStatus: null, toStatus: 'BACKLOG', changedById: user.id } },
        },
      });

      if (assigneeIds.length > 0) {
        await notifyUsers(
          assigneeIds,
          user.id,
          'ASSIGNMENT',
          `${user.name} assigned you to "${task.name}" (bulk import, ${sprint.name})`,
          `/projects/${project.slug}/tasks/${task.id}`
        );
      }

      created.push({ rowNumber, id: task.id, name: task.name, warnings });
    } catch {
      skipped.push({ rowNumber, reason: 'Failed to create this ticket — check its values' });
    }
  }

  return res.status(200).json({ created, skipped });
}
