/**
 * Tickets shared between linked projects (e.g. a Web and a Mobile project for one product).
 *
 * Each project holds its own copy, so status, sprint, assignees, estimates and GitHub key stay separate.
 * Copies are tied together by `Task.sharedId`: the fields below are kept identical across them, and their
 * comments and files are shown together on every copy.
 */
import type { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { validateTicketDeadline } from '@/lib/dateRules';
import { normalizeStages } from '@/lib/statusFlow';
import { getStaffToNotify } from '@/lib/projectLeads';
import { notifyUsers } from '@/lib/notify';

/** The other projects a ticket of this project can be shared with. */
export async function getLinkedProjects(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { linkGroup: true } });
  if (!project?.linkGroup) return [];
  return prisma.project.findMany({
    where: { linkGroup: project.linkGroup, id: { not: projectId } },
    orderBy: { name: 'asc' },
  });
}

/** The same ticket in other projects. */
export async function getCopies(task: { id: string; sharedId: string | null }) {
  if (!task.sharedId) return [];
  return prisma.task.findMany({
    where: { sharedId: task.sharedId, id: { not: task.id } },
    include: { project: true, assignees: true },
    orderBy: { createdAt: 'asc' },
  });
}

/** Why this deadline does not fit a project the ticket is going into, or null when it does. */
export function deadlineProblem(deadline: Date | null, project: { name: string; startDate: Date | null; endDate: Date | null }): string | null {
  if (!deadline) return null;
  const problem = validateTicketDeadline({ deadline, project, checkPast: false });
  return problem ? `${project.name}: ${problem}` : null;
}

/**
 * Adds a copy of a ticket to a linked project. The copy starts in that project's first stage, outside any sprint,
 * keeping only the assignees who belong to that project (web and mobile are usually different people).
 */
export async function shareTask(taskId: string, target: { id: string; slug: string; stages: TaskStatus[] }, actor: { id: string; name: string }) {
  const source = await prisma.task.findUniqueOrThrow({ where: { id: taskId }, include: { assignees: true } });
  const sharedId = source.sharedId ?? source.id;
  const status = normalizeStages(target.stages)[0];
  const members = await prisma.projectMember.findMany({
    where: { projectId: target.id, userId: { in: source.assignees.map((a) => a.userId) } },
    select: { userId: true },
  });
  const assigneeIds = [...new Set(members.map((m) => m.userId))];

  const [, copy] = await prisma.$transaction([
    prisma.task.update({ where: { id: source.id }, data: { sharedId } }),
    prisma.task.create({
      data: {
        sharedId,
        projectId: target.id,
        name: source.name,
        description: source.description,
        rawDescription: source.rawDescription,
        priority: source.priority,
        taskType: source.taskType,
        riskLevel: source.riskLevel,
        deadline: source.deadline,
        status,
        createdById: source.createdById,
        assignees: { create: assigneeIds.map((userId) => ({ userId })) },
        statusEvents: { create: { fromStatus: null, toStatus: status, changedById: actor.id } },
      },
    }),
  ]);

  const recipients = [...new Set([...assigneeIds, ...(await getStaffToNotify(target.id))])];
  await notifyUsers(recipients, actor.id, 'ASSIGNMENT', `${actor.name} shared "${copy.name}" with your project`, `/projects/${target.slug}/tasks/${copy.id}`);
  return copy;
}
