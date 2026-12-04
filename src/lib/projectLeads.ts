import { prisma } from '@/lib/prisma';

/** Who to tell about project-level events: the project's Leads, else any Admin / Project Manager. */
export async function getStaffToNotify(projectId: string): Promise<string[]> {
  const leads = await prisma.projectMember.findMany({
    where: { projectId, role: 'LEAD' },
    select: { userId: true },
  });
  if (leads.length > 0) return leads.map((l) => l.userId);

  const fallback = await prisma.user.findMany({
    where: { isActive: true, role: { in: ['ADMIN', 'PROJECT_MANAGER'] } },
    select: { id: true },
  });
  return fallback.map((u) => u.id);
}
