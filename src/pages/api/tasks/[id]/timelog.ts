import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid task id' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const { minutes, note } = req.body ?? {};
  const parsedMinutes = Number(minutes);
  if (!Number.isFinite(parsedMinutes) || parsedMinutes <= 0) {
    return res.status(400).json({ error: 'minutes must be a positive number' });
  }

  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  const entry = await prisma.timeLogEntry.create({
    data: {
      taskId: id,
      userId: user.id,
      minutes: Math.round(parsedMinutes),
      note: typeof note === 'string' && note.trim() ? note.trim() : null,
    },
    include: { user: true },
  });

  return res.status(201).json({
    entry: {
      id: entry.id,
      minutes: entry.minutes,
      note: entry.note,
      loggedAt: entry.loggedAt.toISOString(),
      userName: entry.user.name,
    },
  });
}
