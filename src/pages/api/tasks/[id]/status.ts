import type { NextApiRequest, NextApiResponse } from 'next';
import { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { notifyUsers } from '@/lib/notify';
import { STATUS_LABELS } from '@/lib/statusFlow';

const VALID_STATUSES = new Set<string>(Object.values(TaskStatus));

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

  const { toStatus, note } = req.body ?? {};
  if (typeof toStatus !== 'string' || !VALID_STATUSES.has(toStatus)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  const task = await prisma.task.findUnique({
    where: { id },
    include: { project: true, assignees: true },
  });
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  const [updated] = await prisma.$transaction([
    prisma.task.update({ where: { id }, data: { status: toStatus as TaskStatus } }),
    prisma.taskStatusEvent.create({
      data: {
        taskId: id,
        fromStatus: task.status,
        toStatus: toStatus as TaskStatus,
        changedById: user.id,
        note: typeof note === 'string' && note.trim() ? note.trim() : null,
      },
    }),
  ]);

  const recipients = [task.createdById, ...task.assignees.map((a) => a.userId)];
  await notifyUsers(
    recipients,
    user.id,
    'STATUS_CHANGE',
    `${user.name} moved "${task.name}" to ${STATUS_LABELS[toStatus as TaskStatus]}`,
    `/projects/${task.project.slug}/tasks/${task.id}`
  );

  return res.status(200).json({ status: updated.status });
}
