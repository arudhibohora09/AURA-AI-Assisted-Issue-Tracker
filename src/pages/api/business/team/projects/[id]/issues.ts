import type { NextApiRequest, NextApiResponse } from 'next';
import type { TaskPriority } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isBusinessTeam } from '@/lib/leadTypes';
import { canAccessProject } from '@/lib/businessAccess';
import { notifyUsers } from '@/lib/notify';

const PRIORITIES: TaskPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];

/**
 * POST { title, brief, priority? } raises a new issue for a project's developers, written by the business
 * development team itself (not forwarded from a client concern). It lands in the project's backlog.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid project id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isBusinessTeam(user.role)) return res.status(403).json({ error: 'Only the business development team can raise issues here' });

  const project = await prisma.project.findUnique({ where: { id } });
  if (!project || !(await canAccessProject(user, project.id))) return res.status(404).json({ error: 'Project not found' });

  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const title = text(req.body?.title);
  const brief = text(req.body?.brief);
  if (!title) return res.status(400).json({ error: 'Give the issue a title' });
  if (!brief) return res.status(400).json({ error: 'Write a short brief for the developers' });
  if (title.length > 200) return res.status(400).json({ error: 'That title is too long' });
  const priority: TaskPriority = PRIORITIES.includes(req.body?.priority) ? req.body.priority : 'NORMAL';

  const task = await prisma.task.create({
    data: {
      projectId: project.id,
      name: title,
      description: brief,
      taskType: 'ISSUE',
      priority,
      createdById: user.id,
      statusEvents: { create: { fromStatus: null, toStatus: 'BACKLOG', changedById: user.id, note: `Raised by ${user.name} (business development)` } },
    },
  });

  const [globalStaff, members] = await Promise.all([
    prisma.user.findMany({ where: { isActive: true, role: { in: ['ADMIN', 'PROJECT_MANAGER'] } }, select: { id: true } }),
    prisma.projectMember.findMany({ where: { projectId: project.id }, select: { userId: true } }),
  ]);
  await notifyUsers([...globalStaff.map((s) => s.id), ...members.map((m) => m.userId)], user.id, 'ASSIGNMENT', `${user.name} (business development) raised an issue on ${project.name}: "${task.name}"`, `/projects/${project.slug}/tasks/${task.id}`);

  return res.status(201).json({ taskId: task.id, projectSlug: project.slug });
}
