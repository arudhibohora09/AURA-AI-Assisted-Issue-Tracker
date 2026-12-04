import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { BOARD_COLUMNS } from '@/lib/statusFlow';
import { slugify, uniqueProjectSlug } from '@/lib/slug';
import { DEFAULT_ENVIRONMENTS, suggestPrefix } from '@/lib/devKeys';
import { validateWithinProject } from '@/lib/dateRules';

function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (user.role !== 'ADMIN' && user.role !== 'PROJECT_MANAGER') {
    return res.status(403).json({ error: 'Only admins and project managers can create projects' });
  }

  const { name, clientName, leadId, description, stages, startDate, endDate, meetings } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Enter a project name' });
  }
  if (typeof clientName !== 'string' || !clientName.trim()) {
    return res.status(400).json({ error: 'Enter the client name' });
  }

  if (!Array.isArray(stages) || stages.length === 0 || !stages.every((s) => (BOARD_COLUMNS as string[]).includes(s))) {
    return res.status(400).json({ error: 'Pick at least one valid stage' });
  }
  const chosenStages = BOARD_COLUMNS.filter((s) => stages.includes(s));

  const start = parseDate(startDate);
  const end = parseDate(endDate);
  if (!start || !end) return res.status(400).json({ error: 'Project start and end dates are required' });
  if (end < start) return res.status(400).json({ error: 'End date must be on or after the start date' });

  const meetingRows: { title: string; startsAt: Date; endsAt: Date | null }[] = [];
  for (const m of Array.isArray(meetings) ? meetings : []) {
    const startsAt = parseDate(m?.startsAt);
    if (!startsAt) return res.status(400).json({ error: 'Each meeting needs a valid date and time' });
    const meetingError = validateWithinProject('A client meeting', startsAt, { startDate: start, endDate: end });
    if (meetingError) return res.status(400).json({ error: meetingError });
    const endsAt = parseDate(m?.endsAt);
    if (endsAt && endsAt < startsAt) return res.status(400).json({ error: 'A meeting cannot end before it starts' });
    meetingRows.push({ title: typeof m?.title === 'string' && m.title.trim() ? m.title.trim() : 'Client meeting', startsAt, endsAt });
  }

  const lead = typeof leadId === 'string' && leadId ? await prisma.user.findFirst({ where: { id: leadId, isActive: true, role: { in: ['ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'QA'] } } }) : null;
  if (!lead) return res.status(400).json({ error: 'Pick a project lead' });

  const slug = await uniqueProjectSlug(slugify(name));
  const takenPrefixes = new Set((await prisma.project.findMany({ where: { keyPrefix: { not: null } }, select: { keyPrefix: true } })).map((p) => p.keyPrefix as string));
  const keyPrefix = suggestPrefix(name, takenPrefixes);

  const project = await prisma.project.create({
    data: {
      name: name.trim(),
      clientName: clientName.trim(),
      slug,
      stages: chosenStages,
      startDate: start,
      endDate: end,
      keyPrefix,
      environments: { create: DEFAULT_ENVIRONMENTS },
      meetings: { create: meetingRows },
      // The chosen lead joins as LEAD so they (and the meeting reminders) belong to the project from day one.
      members: { create: { userId: lead.id, role: 'LEAD' } },
      description: typeof description === 'string' && description.trim() ? description.trim() : null,
    },
  });

  return res.status(201).json({ slug: project.slug });
}
