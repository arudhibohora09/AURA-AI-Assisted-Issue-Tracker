import type { NextApiRequest, NextApiResponse } from 'next';
import { TaskPriority, TaskType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { notifyUsers } from '@/lib/notify';

const VALID_PRIORITIES = new Set<string>(Object.values(TaskPriority));
const VALID_TYPES = new Set<string>(Object.values(TaskType));

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { slug } = req.query;
  if (typeof slug !== 'string') {
    return res.status(400).json({ error: 'Invalid project slug' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }

  const {
    name,
    description,
    rawDescription,
    priority,
    taskType,
    deadline,
    assigneeIds,
  } = req.body ?? {};

  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'name is required' });
  }
  if (typeof description !== 'string' || !description.trim()) {
    return res.status(400).json({ error: 'description is required' });
  }
  if (priority !== undefined && !VALID_PRIORITIES.has(priority)) {
    return res.status(400).json({ error: 'Invalid priority' });
  }
  if (taskType !== undefined && !VALID_TYPES.has(taskType)) {
    return res.status(400).json({ error: 'Invalid taskType' });
  }
  const assigneeIdList: string[] = Array.isArray(assigneeIds)
    ? assigneeIds.filter((id): id is string => typeof id === 'string')
    : [];

  const task = await prisma.task.create({
    data: {
      projectId: project.id,
      name: name.trim(),
      description: description.trim(),
      rawDescription: typeof rawDescription === 'string' && rawDescription.trim() ? rawDescription.trim() : null,
      priority: (priority as TaskPriority) ?? undefined,
      taskType: (taskType as TaskType) ?? undefined,
      deadline: typeof deadline === 'string' && deadline ? new Date(deadline) : null,
      createdById: user.id,
      assignees: {
        create: assigneeIdList.map((userId) => ({ userId })),
      },
      statusEvents: {
        create: {
          fromStatus: null,
          toStatus: 'BACKLOG',
          changedById: user.id,
        },
      },
    },
  });

  await notifyUsers(
    assigneeIdList,
    user.id,
    'ASSIGNMENT',
    `${user.name} assigned you to "${task.name}"`,
    `/projects/${project.slug}/tasks/${task.id}`
  );

  return res.status(201).json({ id: task.id });
}
