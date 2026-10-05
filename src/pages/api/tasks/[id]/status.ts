import type { NextApiRequest, NextApiResponse } from 'next';
import { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { notifyUsers } from '@/lib/notify';
import { STATUS_LABELS } from '@/lib/statusFlow';
import { getStaffToNotify } from '@/lib/clientChat';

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
    include: { project: true, assignees: true, createdBy: true, sprint: true },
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

  const message = `${user.name} moved "${task.name}" to ${STATUS_LABELS[toStatus as TaskStatus]}`;

  // The creator of a client-raised concern is a CLIENT account, which can't open a staff
  // ticket route — send them to the Business Portal instead, where their concerns list its status.
  if (task.createdBy.role === 'CLIENT') {
    await notifyUsers([task.createdById], user.id, 'STATUS_CHANGE', message, '/business');
  } else {
    await notifyUsers([task.createdById], user.id, 'STATUS_CHANGE', message, `/projects/${task.project.slug}/tasks/${task.id}`);
  }
  await notifyUsers(
    task.assignees.map((a) => a.userId),
    user.id,
    'STATUS_CHANGE',
    message,
    `/projects/${task.project.slug}/tasks/${task.id}`
  );

  // Sprint deadlines get no day-of scheduler in this app — the one push notification we
  // can fire reliably is "the sprint just finished," right when the last ticket lands.
  if (task.sprintId && toStatus === 'COMPLETED') {
    const sprintTasks = await prisma.task.findMany({
      where: { sprintId: task.sprintId, parentTaskId: null },
      select: { status: true },
    });
    const allDone = sprintTasks.length > 0 && sprintTasks.every((t) => t.status === 'COMPLETED');
    if (allDone) {
      const leads = await getStaffToNotify(task.project.id);
      await notifyUsers(
        leads,
        user.id,
        'STATUS_CHANGE',
        `Sprint "${task.sprint!.name}" on ${task.project.name} is fully complete — all ${sprintTasks.length} ticket(s) done.`,
        `/projects/${task.project.slug}/sprints/${task.sprintId}`
      );
    }
  }

  return res.status(200).json({ status: updated.status });
}
