import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { notifyUsers } from '@/lib/notify';
import { getCopies } from '@/lib/sharedTickets';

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

  const { body } = req.body ?? {};
  if (typeof body !== 'string' || !body.trim()) {
    return res.status(400).json({ error: 'body is required' });
  }

  const task = await prisma.task.findUnique({
    where: { id },
    include: { project: true, assignees: true },
  });
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  const comment = await prisma.comment.create({
    data: { taskId: id, authorId: user.id, body: body.trim() },
    include: { author: true },
  });

  const recipients = [task.createdById, ...task.assignees.map((a) => a.userId)];
  await notifyUsers(
    recipients,
    user.id,
    'COMMENT',
    `${user.name} commented on "${task.name}"`,
    `/projects/${task.project.slug}/tasks/${task.id}`
  );

  // The discussion is shared, so the other projects' people are told too, with a link to their own copy.
  for (const copy of await getCopies(task)) {
    const others = [copy.createdById, ...copy.assignees.map((a) => a.userId)].filter((userId) => !recipients.includes(userId));
    await notifyUsers(others, user.id, 'COMMENT', `${user.name} commented on "${task.name}"`, `/projects/${copy.project.slug}/tasks/${copy.id}`);
  }

  return res.status(201).json({
    comment: {
      id: comment.id,
      body: comment.body,
      createdAt: comment.createdAt.toISOString(),
      authorName: comment.author.name,
    },
  });
}
