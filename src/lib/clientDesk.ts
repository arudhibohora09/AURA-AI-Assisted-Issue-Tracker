import type { AttachmentKind, User } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { canAccessClient } from '@/lib/businessAccess';
import { clientProgress, type ConcernStatusKey } from '@/lib/concernTypes';

/**
 * Clients talk to the business development (BD) team only. These helpers decide which BD people hear
 * about a client's messages and concerns, and who may work a client's desk.
 */

/** The client's owner; failing that the BD members assigned to the project; failing that the business managers. */
export async function bdRecipients(projectId: string, clientUserId: string): Promise<string[]> {
  const profile = await prisma.clientProfile.findUnique({ where: { userId: clientUserId }, select: { ownerId: true } });
  if (profile?.ownerId) return [profile.ownerId];

  const members = await prisma.projectBusinessMember.findMany({ where: { projectId, user: { isActive: true } }, select: { userId: true } });
  if (members.length > 0) return members.map((m) => m.userId);

  const managers = await prisma.user.findMany({ where: { isActive: true, role: { in: ['BUSINESS_MANAGER', 'ADMIN'] } }, select: { id: true } });
  return managers.map((m) => m.id);
}

/** Where BD works a client's messages and concerns. */
export async function deskLink(clientUserId: string): Promise<string> {
  const profile = await prisma.clientProfile.findUnique({ where: { userId: clientUserId }, select: { id: true } });
  return profile ? `/business/team/clients/${profile.id}` : '/business/team/clients';
}

const DESK_INCLUDE = {
  user: { select: { id: true, name: true, email: true, isActive: true } },
  project: { select: { id: true, name: true, slug: true } },
  owner: { select: { id: true, name: true } },
} as const;

/** A client's profile by their user id, if this BD user may work their desk (managers: all; members: their own clients). */
export async function clientForDesk(user: Pick<User, 'id' | 'role'>, clientUserId: string) {
  const profile = await prisma.clientProfile.findUnique({ where: { userId: clientUserId }, include: DESK_INCLUDE });
  if (!profile) return null;
  return canAccessClient(user, profile) ? profile : null;
}

/** The same, looked up by the profile id used in desk URLs. */
export async function clientForDeskById(user: Pick<User, 'id' | 'role'>, profileId: string) {
  const profile = await prisma.clientProfile.findUnique({ where: { id: profileId }, include: DESK_INCLUDE });
  if (!profile) return null;
  return canAccessClient(user, profile) ? profile : null;
}

export type ConcernAttachmentView = { id: string; kind: AttachmentKind; url: string; filename: string; mimeType: string; sizeBytes: number; caption: string | null };

export function serializeConcernAttachment(a: { id: string; kind: AttachmentKind; storagePath: string; filename: string; mimeType: string; sizeBytes: number; caption: string | null }): ConcernAttachmentView {
  return { id: a.id, kind: a.kind, url: `/api/uploads/${a.storagePath}`, filename: a.filename, mimeType: a.mimeType, sizeBytes: a.sizeBytes, caption: a.caption };
}

/** What the client portal shows for a concern. The linked ticket's stage is reduced to plain progress words. */
export function serializeConcern(c: {
  id: string;
  subject: string;
  description: string;
  status: ConcernStatusKey;
  priority: string;
  resolution: string | null;
  createdAt: Date;
  task: { status: string } | null;
  attachments: { id: string; kind: AttachmentKind; storagePath: string; filename: string; mimeType: string; sizeBytes: number; caption: string | null }[];
  projectName?: string;
}) {
  return {
    id: c.id,
    name: c.subject,
    description: c.description,
    priority: c.priority,
    resolution: c.resolution,
    editable: c.status === 'NEW',
    progress: clientProgress(c.status, c.task?.status ?? null),
    createdAt: c.createdAt.toISOString(),
    ...(c.projectName ? { projectName: c.projectName } : {}),
    attachments: c.attachments.map(serializeConcernAttachment),
  };
}
