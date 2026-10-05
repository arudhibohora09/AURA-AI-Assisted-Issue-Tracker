import type { NextApiRequest, NextApiResponse } from 'next';
import { DeployTarget, RiskLevel, TaskPriority, TaskStatus, TaskType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { notifyUsers } from '@/lib/notify';
import { sanitizeRichText } from '@/lib/richText';

const VALID_PRIORITIES = new Set<string>(Object.values(TaskPriority));
const VALID_TYPES = new Set<string>(Object.values(TaskType));
const VALID_RISK_LEVELS = new Set<string>(Object.values(RiskLevel));
const VALID_STATUSES = new Set<string>(Object.values(TaskStatus));
const VALID_DEPLOY_TARGETS = new Set<string>(Object.values(DeployTarget));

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
  if (!isStaff(user.role)) {
    return res.status(403).json({ error: 'Not available for business accounts' });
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
    riskLevel,
    deployTarget,
    status,
    deadline,
    assigneeIds,
    parentTaskId,
    sprintId,
    storyPoints,
  } = req.body ?? {};

  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'name is required' });
  }
  let validatedParentTaskId: string | null = null;
  if (typeof parentTaskId === 'string' && parentTaskId.trim()) {
    const parent = await prisma.task.findFirst({ where: { id: parentTaskId, projectId: project.id } });
    if (!parent) {
      return res.status(400).json({ error: 'Parent ticket not found in this project' });
    }
    validatedParentTaskId = parent.id;
  }
  if (typeof description !== 'string' || !description.trim()) {
    return res.status(400).json({ error: 'description is required' });
  }
  const sanitizedDescription = sanitizeRichText(description);
  if (!sanitizedDescription.replace(/<[^>]+>/g, '').trim()) {
    return res.status(400).json({ error: 'description is required' });
  }
  if (priority !== undefined && !VALID_PRIORITIES.has(priority)) {
    return res.status(400).json({ error: 'Invalid priority' });
  }
  if (taskType !== undefined && !VALID_TYPES.has(taskType)) {
    return res.status(400).json({ error: 'Invalid taskType' });
  }
  if (riskLevel !== undefined && riskLevel !== null && !VALID_RISK_LEVELS.has(riskLevel)) {
    return res.status(400).json({ error: 'Invalid riskLevel' });
  }
  if (deployTarget !== undefined && deployTarget !== null && !VALID_DEPLOY_TARGETS.has(deployTarget)) {
    return res.status(400).json({ error: 'Invalid deployTarget' });
  }
  if (status !== undefined && !VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  if (storyPoints !== undefined && storyPoints !== null && (!Number.isInteger(storyPoints) || storyPoints < 0 || storyPoints > 1000)) {
    return res.status(400).json({ error: 'storyPoints must be a whole number between 0 and 1000' });
  }
  let validatedSprintId: string | null = null;
  if (typeof sprintId === 'string' && sprintId.trim()) {
    const sprint = await prisma.sprint.findFirst({ where: { id: sprintId, projectId: project.id } });
    if (!sprint) {
      return res.status(400).json({ error: 'Sprint not found in this project' });
    }
    validatedSprintId = sprint.id;
  }
  const initialStatus = (status as TaskStatus) ?? 'BACKLOG';
  const assigneeIdList: string[] = Array.isArray(assigneeIds)
    ? assigneeIds.filter((id): id is string => typeof id === 'string')
    : [];

  const task = await prisma.task.create({
    data: {
      projectId: project.id,
      parentTaskId: validatedParentTaskId,
      sprintId: validatedSprintId,
      name: name.trim(),
      description: sanitizedDescription,
      rawDescription: typeof rawDescription === 'string' && rawDescription.trim() ? rawDescription.trim() : null,
      priority: (priority as TaskPriority) ?? undefined,
      taskType: (taskType as TaskType) ?? undefined,
      riskLevel: (riskLevel as RiskLevel) ?? undefined,
      deployTarget: (deployTarget as DeployTarget) ?? undefined,
      storyPoints: storyPoints ?? null,
      status: initialStatus,
      deadline: typeof deadline === 'string' && deadline ? new Date(deadline) : null,
      createdById: user.id,
      assignees: {
        create: assigneeIdList.map((userId) => ({ userId })),
      },
      statusEvents: {
        create: {
          fromStatus: null,
          toStatus: initialStatus,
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
