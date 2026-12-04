import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { canManageSprints } from '@/lib/sprints';
import { validateMilestones } from '@/lib/sprintMilestones';
import { validateSprintInProject } from '@/lib/dateRules';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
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

  if (req.method === 'PATCH') {
    const canManage = await canManageSprints(user.id, user.role, project.id);
    if (!canManage) {
      return res.status(403).json({ error: 'Only the project lead, a project manager, or an admin can edit sprints' });
    }

    const { name, goal, startDate, endDate, devSubmissionDate, qaHandoverDate } = req.body ?? {};
    if (name !== undefined && (typeof name !== 'string' || !name.trim())) {
      return res.status(400).json({ error: 'Invalid name' });
    }

    let start = sprint.startDate;
    let end = sprint.endDate;
    if (startDate !== undefined) {
      const parsed = new Date(startDate);
      if (Number.isNaN(parsed.getTime())) return res.status(400).json({ error: 'Invalid startDate' });
      start = parsed;
    }
    if (endDate !== undefined) {
      const parsed = new Date(endDate);
      if (Number.isNaN(parsed.getTime())) return res.status(400).json({ error: 'Invalid endDate' });
      if (sprint.status !== 'PLANNED' && parsed.toISOString().slice(0, 10) !== sprint.endDate.toISOString().slice(0, 10)) {
        return res.status(400).json({ error: 'The final release date is fixed once the sprint has started' });
      }
      end = parsed;
    }
    let dev = sprint.devSubmissionDate;
    let qa = sprint.qaHandoverDate;
    for (const [value, assign] of [
      [devSubmissionDate, (d: Date | null) => (dev = d)],
      [qaHandoverDate, (d: Date | null) => (qa = d)],
    ] as const) {
      if (value === undefined) continue;
      if (value === null || value === '') {
        assign(null);
        continue;
      }
      const parsed = typeof value === 'string' ? new Date(value) : new Date(NaN);
      if (Number.isNaN(parsed.getTime())) return res.status(400).json({ error: 'Invalid milestone date' });
      assign(parsed);
    }
    const milestoneError = validateMilestones(start, dev, qa, end);
    if (milestoneError) {
      return res.status(400).json({ error: milestoneError });
    }

    const projectRange = validateSprintInProject(start, end, project);
    if (projectRange) return res.status(400).json({ error: projectRange });

    // Tickets already in the sprint must still fit before its final release date.
    const late = await prisma.task.findFirst({ where: { sprintId: sprint.id, deadline: { gt: new Date(`${end.toISOString().slice(0, 10)}T23:59:59.999Z`) } }, select: { name: true } });
    if (late) return res.status(400).json({ error: `Ticket "${late.name}" is due after the final release date` });

    const updated = await prisma.sprint.update({
      where: { id: sprint.id },
      data: {
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(goal !== undefined ? { goal: typeof goal === 'string' && goal.trim() ? goal.trim() : null } : {}),
        startDate: start,
        devSubmissionDate: dev,
        qaHandoverDate: qa,
        endDate: end,
      },
    });

    return res.status(200).json({
      sprint: {
        id: updated.id,
        name: updated.name,
        goal: updated.goal,
        startDate: updated.startDate.toISOString(),
        endDate: updated.endDate.toISOString(),
      },
    });
  }

  if (req.method === 'DELETE') {
    const canManage = await canManageSprints(user.id, user.role, project.id);
    if (!canManage) {
      return res.status(403).json({ error: 'Only the project lead, a project manager, or an admin can delete sprints' });
    }
    // Tasks aren't deleted — they just fall out of the sprint (Task.sprintId is nullable, onDelete: SetNull).
    await prisma.sprint.delete({ where: { id: sprint.id } });
    return res.status(204).end();
  }

  res.setHeader('Allow', 'PATCH, DELETE');
  return res.status(405).json({ error: 'Method not allowed' });
}
