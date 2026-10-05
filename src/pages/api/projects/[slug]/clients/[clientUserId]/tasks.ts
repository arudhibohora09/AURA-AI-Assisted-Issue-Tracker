import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { slug, clientUserId } = req.query;
  if (typeof slug !== 'string' || typeof clientUserId !== 'string') {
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

  const profile = await prisma.clientProfile.findFirst({ where: { userId: clientUserId, projectId: project.id } });
  if (!profile) {
    return res.status(404).json({ error: 'Client not found on this project' });
  }

  const tasks = await prisma.task.findMany({
    where: { projectId: project.id, createdById: clientUserId, parentTaskId: null },
    orderBy: { createdAt: 'desc' },
    include: { assignees: { include: { user: true } } },
  });

  return res.status(200).json({
    tasks: tasks.map((t) => ({
      id: t.id,
      number: t.number,
      name: t.name,
      status: t.status,
      priority: t.priority,
      taskType: t.taskType,
      isHalted: t.isHalted,
      deployTarget: t.deployTarget,
      deadline: t.deadline ? t.deadline.toISOString() : null,
      assignees: t.assignees.map((a) => a.user.name),
    })),
  });
}
