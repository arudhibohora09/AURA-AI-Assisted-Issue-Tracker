import type { NextApiRequest, NextApiResponse } from 'next';
import { DeployTarget, RiskLevel, TaskPriority, TaskType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { dayKey, validateTicketDeadline } from '@/lib/dateRules';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { sanitizeRichText } from '@/lib/richText';
import { canDeleteTask } from '@/lib/taskAccess';
import { canManageDevelopment } from '@/lib/devAccess';
import { deadlineProblem, getCopies } from '@/lib/sharedTickets';

const VALID_PRIORITIES = new Set<string>(Object.values(TaskPriority));
const VALID_TYPES = new Set<string>(Object.values(TaskType));
const VALID_RISK_LEVELS = new Set<string>(Object.values(RiskLevel));
const VALID_DEPLOY_TARGETS = new Set<string>(Object.values(DeployTarget));

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { id } = req.query;
  if (typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid task id' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (!isStaff(user.role)) {
    return res.status(403).json({ error: 'Not available for business accounts' });
  }

  const task = await prisma.task.findUnique({ where: { id }, include: { project: true } });
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  if (req.method === 'PATCH') {
    const { name, description, priority, taskType, riskLevel, deployTarget, deadline, assigneeIds, sprintId, storyPoints, architecturalChange } = req.body ?? {};

    if (sprintId !== undefined && sprintId !== null) {
      if (typeof sprintId !== 'string') {
        return res.status(400).json({ error: 'Invalid sprintId' });
      }
      const sprint = await prisma.sprint.findFirst({ where: { id: sprintId, projectId: task.projectId } });
      if (!sprint) {
        return res.status(400).json({ error: 'Sprint not found in this project' });
      }
    }

    // Dates: check the deadline as it will be after this edit, against the project, sprint and parent ticket.
    if (deadline !== undefined || sprintId !== undefined) {
      const effectiveDeadline = deadline !== undefined ? (deadline ? new Date(deadline) : null) : task.deadline;
      if (effectiveDeadline && Number.isNaN(effectiveDeadline.getTime())) return res.status(400).json({ error: 'Invalid deadline' });
      if (effectiveDeadline) {
        const effectiveSprintId = sprintId !== undefined ? sprintId : task.sprintId;
        const sprintRow = effectiveSprintId ? await prisma.sprint.findUnique({ where: { id: effectiveSprintId }, select: { endDate: true } }) : null;
        const parent = task.parentTaskId ? await prisma.task.findUnique({ where: { id: task.parentTaskId }, select: { deadline: true } }) : null;
        const changed = deadline !== undefined && (!task.deadline || dayKey(task.deadline) !== dayKey(effectiveDeadline));
        const deadlineError = validateTicketDeadline({ deadline: effectiveDeadline, project: task.project, sprintEnd: sprintRow?.endDate, parentDeadline: parent?.deadline, checkPast: changed });
        if (deadlineError) return res.status(400).json({ error: deadlineError });
        // A parent cannot move earlier than its sub tasks.
        if (deadline !== undefined) {
          const late = await prisma.task.findFirst({ where: { parentTaskId: task.id, deadline: { gt: new Date(`${dayKey(effectiveDeadline)}T23:59:59.999Z`) } }, select: { name: true } });
          if (late) return res.status(400).json({ error: `Sub task "${late.name}" is due after this date` });
        }
      }
    }

    if (name !== undefined && (typeof name !== 'string' || !name.trim())) {
      return res.status(400).json({ error: 'Invalid name' });
    }
    let sanitizedDescription: string | undefined;
    if (description !== undefined) {
      if (typeof description !== 'string' || !description.trim()) {
        return res.status(400).json({ error: 'Invalid description' });
      }
      sanitizedDescription = sanitizeRichText(description);
      if (!sanitizedDescription.replace(/<[^>]+>/g, '').trim()) {
        return res.status(400).json({ error: 'Invalid description' });
      }
    }
    if (priority !== undefined && !VALID_PRIORITIES.has(priority)) {
      return res.status(400).json({ error: 'Invalid priority' });
    }
    if (storyPoints !== undefined && storyPoints !== null && (!Number.isInteger(storyPoints) || storyPoints < 0 || storyPoints > 1000)) {
      return res.status(400).json({ error: 'storyPoints must be a whole number between 0 and 1000' });
    }
    if (architecturalChange !== undefined) {
      if (typeof architecturalChange !== 'boolean') {
        return res.status(400).json({ error: 'architecturalChange must be true or false' });
      }
      // It raises the major version of the next release, so only a lead, project manager or admin may change it.
      if (architecturalChange !== task.architecturalChange) {
        if (!(await canManageDevelopment(user, task.projectId))) {
          return res.status(403).json({ error: 'Only the project lead, a project manager or an admin can mark a ticket as an architectural change' });
        }
        if (task.releaseId) {
          return res.status(409).json({ error: 'This ticket has already shipped in a release, so its version level can no longer change' });
        }
      }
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
    if (assigneeIds !== undefined && !Array.isArray(assigneeIds)) {
      return res.status(400).json({ error: 'Invalid assigneeIds' });
    }

    const assigneeIdList: string[] | undefined = Array.isArray(assigneeIds)
      ? assigneeIds.filter((x): x is string => typeof x === 'string')
      : undefined;

    // Shared fields that really changed are applied to the copies in linked projects as well.
    const nextDeadline = deadline === undefined ? undefined : deadline ? new Date(deadline) : null;
    const shared = {
      ...(name !== undefined && name.trim() !== task.name ? { name: name.trim() } : {}),
      ...(sanitizedDescription !== undefined && sanitizedDescription !== task.description ? { description: sanitizedDescription } : {}),
      ...(priority !== undefined && priority !== task.priority ? { priority: priority as TaskPriority } : {}),
      ...(taskType !== undefined && taskType !== task.taskType ? { taskType: taskType as TaskType } : {}),
      ...(riskLevel !== undefined && riskLevel !== task.riskLevel ? { riskLevel: riskLevel as RiskLevel | null } : {}),
      ...(nextDeadline !== undefined && (nextDeadline && dayKey(nextDeadline)) !== (task.deadline && dayKey(task.deadline)) ? { deadline: nextDeadline } : {}),
    };
    const copies = Object.keys(shared).length > 0 ? await getCopies(task) : [];
    if (copies.length > 0 && shared.taskType === 'CLIENT_CONCERN') {
      return res.status(400).json({ error: 'A shared ticket cannot become a client issue' });
    }
    if (shared.deadline) {
      for (const copy of copies) {
        const sprintRow = copy.sprintId ? await prisma.sprint.findUnique({ where: { id: copy.sprintId }, select: { endDate: true } }) : null;
        const problem =
          deadlineProblem(shared.deadline, copy.project) ??
          (sprintRow && dayKey(shared.deadline) > dayKey(sprintRow.endDate) ? `${copy.project.name}: the deadline is after that ticket's sprint ends` : null);
        if (problem) return res.status(400).json({ error: problem });
      }
    }
    if (copies.length > 0) {
      await prisma.task.updateMany({ where: { id: { in: copies.map((c) => c.id) } }, data: shared });
    }

    const updated = await prisma.task.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(sanitizedDescription !== undefined ? { description: sanitizedDescription } : {}),
        ...(priority !== undefined ? { priority: priority as TaskPriority } : {}),
        ...(taskType !== undefined ? { taskType: taskType as TaskType } : {}),
        ...(riskLevel !== undefined ? { riskLevel: riskLevel as RiskLevel | null } : {}),
        ...(deployTarget !== undefined ? { deployTarget: deployTarget as DeployTarget | null } : {}),
        ...(deadline !== undefined ? { deadline: deadline ? new Date(deadline) : null } : {}),
        ...(sprintId !== undefined ? { sprintId: sprintId || null } : {}),
        ...(storyPoints !== undefined ? { storyPoints } : {}),
        ...(architecturalChange !== undefined ? { architecturalChange } : {}),
        ...(assigneeIdList !== undefined
          ? { assignees: { deleteMany: {}, create: assigneeIdList.map((userId) => ({ userId })) } }
          : {}),
      },
      include: { assignees: { include: { user: true } } },
    });

    return res.status(200).json({
      task: {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        priority: updated.priority,
        taskType: updated.taskType,
        riskLevel: updated.riskLevel,
        deployTarget: updated.deployTarget,
        deadline: updated.deadline ? updated.deadline.toISOString() : null,
        sprintId: updated.sprintId,
        storyPoints: updated.storyPoints,
        architecturalChange: updated.architecturalChange,
        assignees: updated.assignees.map((a) => a.user.name),
        assigneeIds: updated.assignees.map((a) => a.userId),
      },
    });
  }

  if (req.method === 'DELETE') {
    if (!canDeleteTask(user, task)) {
      return res.status(403).json({ error: 'You can only delete tickets you created. Ask an admin to delete other tickets.' });
    }
    await prisma.task.delete({ where: { id } });
    return res.status(204).end();
  }

  res.setHeader('Allow', 'PATCH, DELETE');
  return res.status(405).json({ error: 'Method not allowed' });
}
