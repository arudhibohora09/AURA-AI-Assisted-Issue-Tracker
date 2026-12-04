import { prisma } from '@/lib/prisma';
import { sprintDoneStatuses } from '@/lib/statusFlow';

export { getSprintDeadlineStatus, type SprintDeadlineStatus } from '@/lib/sprintStatus';

/** Sprint planning is a lead-level decision — same permission bar as replying to a client thread. */
export async function canManageSprints(userId: string, userRole: string, projectId: string): Promise<boolean> {
  if (userRole === 'ADMIN') return true;
  const membership = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
  });
  return membership?.role === 'LEAD' || userRole === 'PROJECT_MANAGER';
}

export type SprintProgress = {
  total: number;
  completed: number;
  reverted: number;
  inProgress: number;
  percentComplete: number;
  totalPoints: number;
  completedPoints: number;
};

export type SprintRow = {
  id: string;
  name: string;
  goal: string | null;
  status: 'PLANNED' | 'ACTIVE' | 'COMPLETED';
  startDate: string;
  endDate: string;
  createdByName: string;
  progress: SprintProgress;
};

export function summarizeTasks(tasks: { status: string; storyPoints?: number | null }[], endStage?: string): SprintProgress {
  const doneSet = new Set<string>(sprintDoneStatuses(endStage));
  const total = tasks.length;
  const completed = tasks.filter((t) => doneSet.has(t.status)).length;
  const reverted = tasks.filter((t) => t.status === 'REVERTED').length;
  return {
    total,
    completed,
    reverted,
    inProgress: total - completed - reverted,
    percentComplete: total > 0 ? Math.round((completed / total) * 100) : 0,
    totalPoints: tasks.reduce((sum, t) => sum + (t.storyPoints ?? 0), 0),
    completedPoints: tasks.filter((t) => doneSet.has(t.status)).reduce((sum, t) => sum + (t.storyPoints ?? 0), 0),
  };
}

export async function getProjectSprints(projectId: string): Promise<SprintRow[]> {
  const sprints = await prisma.sprint.findMany({
    where: { projectId },
    orderBy: { startDate: 'desc' },
    include: {
      createdBy: true,
      tasks: { where: { parentTaskId: null }, select: { status: true, storyPoints: true } },
    },
  });

  return sprints.map((s) => ({
    id: s.id,
    name: s.name,
    goal: s.goal,
    status: s.status,
    startDate: s.startDate.toISOString(),
    endDate: s.endDate.toISOString(),
    createdByName: s.createdBy.name,
    progress: summarizeTasks(s.tasks, s.endStage),
  }));
}
