import type { User } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/** Admins and project managers see every project; other staff only the projects they belong to. Clients never use staff endpoints. */
export async function canAccessProject(user: Pick<User, 'id' | 'role'>, projectId: string): Promise<boolean> {
  if (user.role === 'ADMIN' || user.role === 'PROJECT_MANAGER') return true;
  if (user.role === 'CLIENT' || user.role === 'SALES' || user.role === 'BUSINESS_MANAGER') return false;
  const membership = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId: user.id } } });
  return !!membership;
}
