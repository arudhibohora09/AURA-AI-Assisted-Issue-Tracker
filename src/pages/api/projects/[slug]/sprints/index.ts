import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { notifyUsers } from '@/lib/notify';
import { getProjectMembers } from '@/lib/chat';
import { canManageSprints } from '@/lib/sprints';
import { validateMilestones } from '@/lib/sprintMilestones';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { slug } = req.query;
  if (typeof slug !== 'string') {
    return res.status(400).json({ error: 'Invalid project slug' });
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

  const canManage = await canManageSprints(user.id, user.role, project.id);
  if (!canManage) {
    return res.status(403).json({ error: 'Only the project lead, a project manager, or an admin can plan sprints' });
  }

  const { name, goal, startDate, endDate, devSubmissionDate, qaHandoverDate } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'name is required' });
  }
  if (typeof startDate !== 'string' || !startDate || typeof endDate !== 'string' || !endDate) {
    return res.status(400).json({ error: 'startDate and endDate are required' });
  }
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return res.status(400).json({ error: 'Invalid dates' });
  }
  const parseOptional = (v: unknown): Date | null | undefined => {
    if (v === undefined || v === null || v === '') return null;
    if (typeof v !== 'string') return undefined;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? undefined : d;
  };
  const dev = parseOptional(devSubmissionDate);
  const qa = parseOptional(qaHandoverDate);
  if (dev === undefined || qa === undefined) {
    return res.status(400).json({ error: 'Invalid milestone dates' });
  }
  if (!dev || !qa) {
    return res.status(400).json({ error: 'Developer submission and QA handover dates are required' });
  }
  const milestoneError = validateMilestones(start, dev, qa, end);
  if (milestoneError) {
    return res.status(400).json({ error: milestoneError });
  }

  const sprint = await prisma.sprint.create({
    data: {
      projectId: project.id,
      name: name.trim(),
      goal: typeof goal === 'string' && goal.trim() ? goal.trim() : null,
      startDate: start,
      devSubmissionDate: dev,
      qaHandoverDate: qa,
      endDate: end,
      createdById: user.id,
    },
  });

  const members = await getProjectMembers(project.id);
  await notifyUsers(
    members.map((m) => m.id),
    user.id,
    'ASSIGNMENT',
    `${user.name} planned "${sprint.name}" for ${project.name} (${start.toLocaleDateString()} – ${end.toLocaleDateString()})`,
    `/projects/${project.slug}/sprints/${sprint.id}`
  );

  return res.status(201).json({ id: sprint.id });
}
