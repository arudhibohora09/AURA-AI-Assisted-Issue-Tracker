import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { canManageSprints } from '@/lib/sprints';
import { sprintDoneStatuses } from '@/lib/statusFlow';
import { dayKey, formatDay, todayKey } from '@/lib/dateRules';

/** POST { action: 'start' } or { action: 'complete', moveTo: 'backlog' | <sprintId> }. */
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
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isStaff(user.role)) return res.status(403).json({ error: 'Not available for business accounts' });

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return res.status(404).json({ error: 'Project not found' });

  if (!(await canManageSprints(user.id, user.role, project.id))) {
    return res.status(403).json({ error: 'Only the project lead, a project manager, or an admin can start or complete sprints' });
  }

  const sprint = await prisma.sprint.findFirst({ where: { id: sprintId, projectId: project.id } });
  if (!sprint) return res.status(404).json({ error: 'Sprint not found' });

  const { action, moveTo } = req.body ?? {};

  if (action === 'start') {
    if (sprint.status !== 'PLANNED') {
      return res.status(400).json({ error: 'Only a planned sprint can be started' });
    }
    if (dayKey(sprint.startDate) > todayKey()) {
      return res.status(400).json({ error: `This sprint is planned to start on ${formatDay(sprint.startDate)}. Edit its start date first if it should begin earlier.` });
    }
    const active = await prisma.sprint.findFirst({ where: { projectId: project.id, status: 'ACTIVE' } });
    if (active) {
      return res.status(400).json({ error: `"${active.name}" is already active — complete it before starting another sprint` });
    }
    await prisma.sprint.update({ where: { id: sprint.id }, data: { status: 'ACTIVE' } });
    return res.status(200).json({ status: 'ACTIVE' });
  }

  if (action === 'complete') {
    if (sprint.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'Only an active sprint can be completed' });
    }

    let targetSprintId: string | null = null;
    if (typeof moveTo === 'string' && moveTo !== 'backlog') {
      const target = await prisma.sprint.findFirst({ where: { id: moveTo, projectId: project.id, status: { not: 'COMPLETED' } } });
      if (!target || target.id === sprint.id) {
        return res.status(400).json({ error: 'Choose a planned sprint or the backlog for unfinished items' });
      }
      targetSprintId = target.id;
    }

    const [moved] = await prisma.$transaction([
      prisma.task.updateMany({
        where: { sprintId: sprint.id, status: { notIn: sprintDoneStatuses(sprint.endStage) } },
        data: { sprintId: targetSprintId },
      }),
      prisma.sprint.update({ where: { id: sprint.id }, data: { status: 'COMPLETED', completedAt: new Date() } }),
    ]);
    return res.status(200).json({ status: 'COMPLETED', movedCount: moved.count, movedTo: targetSprintId ?? 'backlog' });
  }

  return res.status(400).json({ error: 'action must be "start" or "complete"' });
}
