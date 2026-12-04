import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { dayKey, formatDay } from '@/lib/dateRules';

function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** PATCH { name, clientName, description, startDate, endDate }: admins edit a project's details. The URL slug never changes. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { slug } = req.query;
  if (typeof slug !== 'string') return res.status(400).json({ error: 'Invalid project slug' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (user.role !== 'ADMIN') return res.status(403).json({ error: 'Only admins can edit project details' });

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const { name, clientName, description, startDate, endDate } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Enter a project name' });
  if (typeof clientName !== 'string' || !clientName.trim()) return res.status(400).json({ error: 'Enter the client name' });
  const start = parseDate(startDate);
  const end = parseDate(endDate);
  if (!start || !end) return res.status(400).json({ error: 'Project start and end dates are required' });
  if (end < start) return res.status(400).json({ error: 'End date must be on or after the start date' });

  // The project cannot end before work that is already planned inside it.
  const [lastTask, lastSprint, lastMeeting] = await Promise.all([
    prisma.task.findFirst({ where: { projectId: project.id, deadline: { not: null } }, orderBy: { deadline: 'desc' }, select: { deadline: true } }),
    prisma.sprint.findFirst({ where: { projectId: project.id }, orderBy: { endDate: 'desc' }, select: { endDate: true, name: true } }),
    prisma.projectMeeting.findFirst({ where: { projectId: project.id }, orderBy: { startsAt: 'desc' }, select: { startsAt: true } }),
  ]);
  const blockers: [string, Date | null | undefined][] = [
    ['a ticket deadline', lastTask?.deadline],
    [`sprint "${lastSprint?.name}"`, lastSprint?.endDate],
    ['a client meeting', lastMeeting?.startsAt],
  ];
  for (const [what, date] of blockers) {
    if (date && dayKey(date) > dayKey(end)) {
      return res.status(400).json({ error: `The project cannot end before ${what} on ${formatDay(date)}. Move that first.` });
    }
  }
  const startBlock = await prisma.sprint.findFirst({ where: { projectId: project.id, startDate: { lt: new Date(dayKey(start)) } }, select: { name: true } });
  if (startBlock) return res.status(400).json({ error: `The project cannot start after sprint "${startBlock.name}" begins.` });

  await prisma.project.update({
    where: { id: project.id },
    data: {
      name: name.trim(),
      clientName: clientName.trim(),
      description: typeof description === 'string' && description.trim() ? description.trim() : null,
      startDate: start,
      endDate: end,
    },
  });
  return res.status(200).json({ slug: project.slug });
}
