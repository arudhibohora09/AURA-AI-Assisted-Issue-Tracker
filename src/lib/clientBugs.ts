import { prisma } from '@/lib/prisma';

export type ClientBugRow = {
  taskId: string;
  projectName: string;
  projectSlug: string;
  name: string;
  status: string;
  priority: string;
  reportedAt: string;
};

/** Client issues forwarded to the developers by business development (taskType CLIENT_CONCERN) on `date`, newest first. */
export async function getClientBugsForDate(date: Date): Promise<ClientBugRow[]> {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

  const tasks = await prisma.task.findMany({
    where: {
      taskType: 'CLIENT_CONCERN',
      parentTaskId: null,
      createdAt: { gte: start, lt: end },
    },
    orderBy: { createdAt: 'desc' },
    include: { project: { select: { name: true, slug: true } } },
  });

  return tasks.map((t) => ({
    taskId: t.id,
    projectName: t.project.name,
    projectSlug: t.project.slug,
    name: t.name,
    status: t.status,
    priority: t.priority,
    reportedAt: t.createdAt.toISOString(),
  }));
}
