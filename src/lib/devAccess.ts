import type { User } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/** Who may connect GitHub and change a project's key, environments and automation. */
export async function canManageDevelopment(user: Pick<User, 'id' | 'role'>, projectId: string): Promise<boolean> {
  if (user.role === 'ADMIN' || user.role === 'PROJECT_MANAGER') return true;
  const membership = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId: user.id } } });
  return membership?.role === 'LEAD';
}
