import type { NextApiRequest, NextApiResponse } from 'next';
import { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { notifyUsers } from '@/lib/notify';
import { normalizeStages, sprintDoneStatuses, sprintStages, STATUS_LABELS } from '@/lib/statusFlow';
import { getStaffToNotify } from '@/lib/projectLeads';
import { syncConcernAfterStatus } from '@/lib/concernSync';
import { getCopies } from '@/lib/sharedTickets';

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

  if (toStatus !== task.status && !normalizeStages(task.project.stages).includes(toStatus as TaskStatus)) {
    return res.status(400).json({ error: `"${STATUS_LABELS[toStatus as TaskStatus]}" is not a stage of this project` });
  }

  if (task.sprint && toStatus !== task.status && !sprintStages(task.sprint.stages, task.project.stages).includes(toStatus as TaskStatus)) {
    return res.status(400).json({ error: `"${STATUS_LABELS[toStatus as TaskStatus]}" is not a stage of sprint "${task.sprint.name}"` });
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

  // A ticket forwarded from a client concern reports back to business development, who tell the client.
  // Anything else notifies the person who created it.
  const fromConcern = await syncConcernAfterStatus(task.id, toStatus as TaskStatus, user.id, user.name);
  if (!fromConcern) {
    await notifyUsers([task.createdById], user.id, 'STATUS_CHANGE', message, `/projects/${task.project.slug}/tasks/${task.id}`);
  }
  await notifyUsers(
    task.assignees.map((a) => a.userId),
    user.id,
    'STATUS_CHANGE',
    message,
    `/projects/${task.project.slug}/tasks/${task.id}`
  );

  // The people working the same ticket in a linked project hear when this side is done.
  if (toStatus === 'COMPLETED' && task.status !== 'COMPLETED') {
    for (const copy of await getCopies(task)) {
      await notifyUsers(
        copy.assignees.map((a) => a.userId),
        user.id,
        'STATUS_CHANGE',
        `"${task.name}" is now completed on ${task.project.name}`,
        `/projects/${copy.project.slug}/tasks/${copy.id}`
      );
    }
  }

  // Sprint deadlines get no day-of scheduler in this app — the one push notification we
  // can fire reliably is "the sprint just finished," right when the last ticket lands.
  const doneStatuses = sprintDoneStatuses(task.sprint?.endStage);
  if (task.sprintId && doneStatuses.includes(toStatus as TaskStatus)) {
    const sprintTasks = await prisma.task.findMany({
      where: { sprintId: task.sprintId, parentTaskId: null },
      select: { status: true },
    });
    const allDone = sprintTasks.length > 0 && sprintTasks.every((t) => doneStatuses.includes(t.status));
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
