import type { User } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { isBusinessManager, isBusinessTeam } from '@/lib/leadTypes';
import { businessProjectIds } from '@/lib/businessAccess';
import { getStaffToNotify } from '@/lib/projectLeads';
import { notifyUsers } from '@/lib/notify';

/**
 * Each project has one working thread between its developers and the business development (BD) team.
 * Clients are not in it; it is where BD and developers talk about the issues BD forwards.
 */

export type BdChatAttachment = { id: string; kind: string; url: string; filename: string; mimeType: string; sizeBytes: number };
export type BdChatMessage = { id: string; body: string; createdAt: string; senderId: string; senderName: string; side: 'BD' | 'DEV'; mine: boolean; attachments: BdChatAttachment[] };

export function sideOfRole(role: string): 'BD' | 'DEV' {
  return role === 'SALES' || role === 'BUSINESS_MANAGER' ? 'BD' : 'DEV';
}

/** Admins and project managers always; BD members on projects they are assigned to or whose clients they own; developers and QA who are on the project. */
export async function canUseBdChannel(user: Pick<User, 'id' | 'role'>, projectId: string): Promise<boolean> {
  if (user.role === 'CLIENT') return false;
  if (user.role === 'ADMIN' || user.role === 'PROJECT_MANAGER') return true;

  if (isBusinessTeam(user.role)) {
    if (isBusinessManager(user.role)) return true;
    const ids = await businessProjectIds(user);
    if (ids === null || ids.includes(projectId)) return true;
    return Boolean(await prisma.clientProfile.findFirst({ where: { projectId, ownerId: user.id }, select: { id: true } }));
  }

  const roster = await prisma.projectMember.count({ where: { projectId } });
  if (roster === 0) return true;
  return Boolean(await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId, userId: user.id } }, select: { id: true } }));
}

/** BD people on a project: owners of its clients and the members assigned to it; else the business managers. */
export async function bdProjectRecipients(projectId: string): Promise<string[]> {
  const [owners, members] = await Promise.all([
    prisma.clientProfile.findMany({ where: { projectId, ownerId: { not: null } }, select: { ownerId: true } }),
    prisma.projectBusinessMember.findMany({ where: { projectId, user: { isActive: true } }, select: { userId: true } }),
  ]);
  const ids = new Set<string>([...owners.map((o) => o.ownerId as string), ...members.map((m) => m.userId)]);
  if (ids.size > 0) return [...ids];
  const managers = await prisma.user.findMany({ where: { isActive: true, role: { in: ['BUSINESS_MANAGER', 'ADMIN'] } }, select: { id: true } });
  return managers.map((m) => m.id);
}

/** Developer-side people to tell: the project's leads, else admins / project managers. */
export const devProjectRecipients = getStaffToNotify;

type BdMessageRow = {
  id: string;
  body: string;
  createdAt: Date;
  senderId: string;
  sender: { name: string; role: string };
  attachments: { id: string; kind: string; storagePath: string; filename: string; mimeType: string; sizeBytes: number }[];
};

export function serializeBdMessage(viewerId: string, m: BdMessageRow): BdChatMessage {
  return {
    id: m.id,
    body: m.body,
    createdAt: m.createdAt.toISOString(),
    senderId: m.senderId,
    senderName: m.sender.name,
    side: sideOfRole(m.sender.role),
    mine: m.senderId === viewerId,
    attachments: m.attachments.map((a) => ({ id: a.id, kind: a.kind, url: `/api/uploads/${a.storagePath}`, filename: a.filename, mimeType: a.mimeType, sizeBytes: a.sizeBytes })),
  };
}

export const BD_MESSAGE_INCLUDE = { sender: { select: { name: true, role: true } }, attachments: true } as const;

/** Everyone in a project's developer / business development thread: who can be @mentioned. */
export async function bdChannelPeople(projectId: string): Promise<{ id: string; name: string }[]> {
  const [members, bd] = await Promise.all([
    prisma.projectMember.findMany({ where: { projectId, user: { isActive: true } }, select: { user: { select: { id: true, name: true } } } }),
    bdProjectRecipients(projectId),
  ]);
  const bdUsers = await prisma.user.findMany({ where: { id: { in: bd }, isActive: true }, select: { id: true, name: true } });
  const byId = new Map<string, { id: string; name: string }>();
  for (const m of members) byId.set(m.user.id, m.user);
  for (const u of bdUsers) byId.set(u.id, u);
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Tells the other side about a new message, and anyone @mentioned in it. */
export async function notifyBdMessage(opts: { project: { id: string; slug: string; name: string }; sender: { id: string; name: string; role: string }; mentioned: string[]; text: string }) {
  const { project, sender, mentioned, text } = opts;
  const fromBd = sideOfRole(sender.role) === 'BD';
  const devLink = `/projects/${project.slug}/client-issues`;
  const bdLink = `/business/team/projects/${project.slug}`;
  if (mentioned.length > 0) {
    const people = await prisma.user.findMany({ where: { id: { in: mentioned } }, select: { id: true, role: true } });
    for (const p of people) {
      await notifyUsers([p.id], sender.id, 'MENTION', `${sender.name} mentioned you in the ${project.name} developer chat`, sideOfRole(p.role) === 'BD' ? bdLink : devLink);
    }
  }
  const others = fromBd ? await devProjectRecipients(project.id) : await bdProjectRecipients(project.id);
  const skip = new Set(mentioned);
  await notifyUsers(others.filter((id) => !skip.has(id)), sender.id, 'MENTION', fromBd ? `${sender.name} (business development) messaged the ${project.name} team: ${text}` : `${sender.name} messaged business development on ${project.name}: ${text}`, fromBd ? devLink : bdLink);
}
