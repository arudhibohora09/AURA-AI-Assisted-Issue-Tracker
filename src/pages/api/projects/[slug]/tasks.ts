import type { NextApiRequest, NextApiResponse } from 'next';
import { DeployTarget, RiskLevel, TaskPriority, TaskStatus, TaskType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { notifyUsers } from '@/lib/notify';
import { sanitizeRichText } from '@/lib/richText';
import { normalizeStages, STATUS_LABELS } from '@/lib/statusFlow';
import { canManageDevelopment } from '@/lib/devAccess';
import { validateTicketDeadline } from '@/lib/dateRules';
import { deadlineProblem, getLinkedProjects, shareTask } from '@/lib/sharedTickets';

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
    architecturalChange,
    alsoInProjectIds,
  } = req.body ?? {};

  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Enter a ticket title' });
  }
  if (architecturalChange !== undefined && typeof architecturalChange !== 'boolean') {
    return res.status(400).json({ error: 'architecturalChange must be true or false' });
  }
  // Marking a ticket as an architectural change raises the major version, so only a lead, project manager or admin may.
  if (architecturalChange === true && !(await canManageDevelopment(user, project.id))) {
    return res.status(403).json({ error: 'Only the project lead, a project manager or an admin can mark a ticket as an architectural change' });
  }
  let deadlineDate: Date | null = null;
  if (typeof deadline === 'string' && deadline) {
    deadlineDate = new Date(deadline);
    if (Number.isNaN(deadlineDate.getTime())) return res.status(400).json({ error: 'Invalid deadline' });
  }
  let parentDeadline: Date | null = null;
  let validatedParentTaskId: string | null = null;
  if (typeof parentTaskId === 'string' && parentTaskId.trim()) {
    const parent = await prisma.task.findFirst({ where: { id: parentTaskId, projectId: project.id } });
    if (!parent) {
      return res.status(400).json({ error: 'Parent ticket not found in this project' });
    }
    if (await prisma.clientConcern.findUnique({ where: { taskId: parent.id }, select: { id: true } })) {
      return res.status(400).json({ error: 'Client issues do not take sub tasks. Use comments and the time log.' });
    }
    validatedParentTaskId = parent.id;
    parentDeadline = parent.deadline;
  }
  if (typeof description !== 'string' || !description.trim()) {
    return res.status(400).json({ error: 'Enter a description for the ticket' });
  }
  const sanitizedDescription = sanitizeRichText(description);
  if (!sanitizedDescription.replace(/<[^>]+>/g, '').trim()) {
    return res.status(400).json({ error: 'Enter a description for the ticket' });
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
  let sprintEnd: Date | null = null;
  if (typeof sprintId === 'string' && sprintId.trim()) {
    const sprint = await prisma.sprint.findFirst({ where: { id: sprintId, projectId: project.id } });
    if (!sprint) {
      return res.status(400).json({ error: 'Sprint not found in this project' });
    }
    validatedSprintId = sprint.id;
    sprintEnd = sprint.endDate;
  }
  if (deadlineDate) {
    const deadlineError = validateTicketDeadline({ deadline: deadlineDate, project, sprintEnd, parentDeadline, checkPast: true });
    if (deadlineError) return res.status(400).json({ error: deadlineError });
  }
  const projectStages = normalizeStages(project.stages);
  if (status !== undefined && !projectStages.includes(status as TaskStatus)) {
    return res.status(400).json({ error: `"${STATUS_LABELS[status as TaskStatus]}" is not a stage of this project` });
  }
  const initialStatus = (status as TaskStatus) ?? projectStages[0];
  const assigneeIdList: string[] = Array.isArray(assigneeIds)
    ? assigneeIds.filter((id): id is string => typeof id === 'string')
    : [];

  // Linked projects (e.g. Mobile) that should get this ticket too. All are checked before anything is created.
  const alsoIds: string[] = Array.isArray(alsoInProjectIds) ? [...new Set(alsoInProjectIds.filter((x): x is string => typeof x === 'string'))] : [];
  const linked = alsoIds.length > 0 ? await getLinkedProjects(project.id) : [];
  const targets = linked.filter((p) => alsoIds.includes(p.id));
  if (targets.length !== alsoIds.length) {
    return res.status(400).json({ error: 'That project is not linked to this one' });
  }
  if (targets.length > 0) {
    if (validatedParentTaskId) return res.status(400).json({ error: 'Sub tasks cannot be shared. Share the main ticket.' });
    if (taskType === 'CLIENT_CONCERN') return res.status(400).json({ error: 'Client issues cannot be shared' });
    const problem = targets.map((p) => deadlineProblem(deadlineDate, p)).find(Boolean);
    if (problem) return res.status(400).json({ error: problem });
  }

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
      architecturalChange: architecturalChange === true,
      status: initialStatus,
      deadline: deadlineDate,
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

  for (const target of targets) await shareTask(task.id, target, user);

  return res.status(201).json({ id: task.id });
}
