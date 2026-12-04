import type { Prisma, User } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { isBusinessManager } from '@/lib/leadTypes';

type Actor = Pick<User, 'id' | 'role'>;

// Managers (and admins) see everything. Members see only the projects they are assigned to, and within those:
// the leads they own plus the unassigned pool (so new enquiries can be picked up), and the clients they own.
// Enquiries from aura's own site (no project) are a shared pool every member can pick up.

/** Project ids a member is assigned to, or null when the actor sees every project. */
export async function businessProjectIds(user: Actor): Promise<string[] | null> {
  if (isBusinessManager(user.role)) return null;
  const rows = await prisma.projectBusinessMember.findMany({ where: { userId: user.id }, select: { projectId: true } });
  return rows.map((r) => r.projectId);
}

export async function projectScope(user: Actor): Promise<Prisma.ProjectWhereInput> {
  return isBusinessManager(user.role) ? {} : { businessMembers: { some: { userId: user.id } } };
}

export async function canAccessProject(user: Actor, projectId: string): Promise<boolean> {
  const ids = await businessProjectIds(user);
  return ids === null || ids.includes(projectId);
}

export async function leadScope(user: Actor): Promise<Prisma.LeadWhereInput> {
  const ids = await businessProjectIds(user);
  if (ids === null) return {};
  return { OR: [{ ownerId: user.id }, { ownerId: null, OR: [{ projectId: null }, { projectId: { in: ids } }] }] };
}

export async function canAccessLead(user: Actor, lead: { ownerId: string | null; projectId: string | null }): Promise<boolean> {
  const ids = await businessProjectIds(user);
  if (ids === null || lead.ownerId === user.id) return true;
  return lead.ownerId === null && (lead.projectId === null || ids.includes(lead.projectId));
}

export function clientScope(user: Actor): Prisma.ClientProfileWhereInput {
  return isBusinessManager(user.role) ? {} : { ownerId: user.id };
}

export function canAccessClient(user: Actor, client: { ownerId: string | null }): boolean {
  return isBusinessManager(user.role) || client.ownerId === user.id;
}
