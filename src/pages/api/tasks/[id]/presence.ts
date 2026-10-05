import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { broadcastToProject } from '@/lib/chat';
import { releasePresence, touchPresence } from '@/lib/presence';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { id } = req.query;
  if (typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid task id' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const task = await prisma.task.findUnique({ where: { id }, select: { projectId: true } });
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  if (req.method === 'POST') {
    const { holder, isSelf } = await touchPresence(id, user.id);
    await broadcastToProject(task.projectId, 'task-presence', { taskId: id, holder });
    return res.status(200).json({ holder, isSelf });
  }

  if (req.method === 'DELETE') {
    const released = await releasePresence(id, user.id);
    if (released) {
      await broadcastToProject(task.projectId, 'task-presence', { taskId: id, holder: null });
    }
    return res.status(204).end();
  }

  res.setHeader('Allow', 'POST, DELETE');
  return res.status(405).json({ error: 'Method not allowed' });
}
