import { prisma } from '@/lib/prisma';

export type TeamAccess = 'full' | 'lead' | 'none';

/**
 * Admins and project managers manage every team. A project's own lead can add and remove
 * its developers and QA, but cannot hand out or take away the Lead role itself.
 * A project with no lead yet can be set up by any staff member, so it is never stuck without one.
 */
export async function teamAccess(user: { id: string; role: string }, projectId: string): Promise<TeamAccess> {
  if (user.role === 'ADMIN' || user.role === 'PROJECT_MANAGER') return 'full';
  if (user.role === 'CLIENT') return 'none';
  const leads = await prisma.projectMember.count({ where: { projectId, role: 'LEAD' } });
  if (leads === 0) return 'full';
  const membership = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId: user.id } }, select: { role: true } });
  return membership?.role === 'LEAD' ? 'lead' : 'none';
}
