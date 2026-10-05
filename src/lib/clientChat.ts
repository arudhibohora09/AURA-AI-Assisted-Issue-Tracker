import type { AttachmentKind } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { extractMentionedUserIds } from '@/lib/mentions';
import { notifyUsers } from '@/lib/notify';

/** Who to notify on the staff side of a client's 1:1 thread: the project's Leads, else any Admin/PM. */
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

/** Client threads are lead-only to reply on — everyone else on staff can read, not send. */
export async function canReplyToClient(userId: string, userRole: string, projectId: string): Promise<boolean> {
  if (userRole === 'ADMIN') return true;
  const membership = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
  });
  return membership?.role === 'LEAD';
}

export type ClientAttachment = {
  id: string;
  kind: AttachmentKind;
  url: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
};

export type ClientChatMessage = {
  id: string;
  body: string;
  mentionedUserIds: string[];
  createdAt: string;
  senderId: string;
  senderName: string;
  fromClient: boolean;
  attachments: ClientAttachment[];
};

type MessageWithSender = {
  id: string;
  body: string;
  mentionedUserIds: string[];
  createdAt: Date;
  senderId: string;
  clientUserId: string;
  sender: { name: string };
  attachments: {
    id: string;
    kind: AttachmentKind;
    storagePath: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  }[];
};

export function serializeClientMessage(m: MessageWithSender): ClientChatMessage {
  return {
    id: m.id,
    body: m.body,
    mentionedUserIds: m.mentionedUserIds,
    createdAt: m.createdAt.toISOString(),
    senderId: m.senderId,
    senderName: m.sender.name,
    fromClient: m.senderId === m.clientUserId,
    attachments: m.attachments.map((a) => ({
      id: a.id,
      kind: a.kind,
      url: `/api/uploads/${a.storagePath}`,
      filename: a.filename,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
    })),
  };
}

/** Who the client is allowed to @mention in their own thread: the project's Lead(s) (or the ADMIN/PM fallback). */
export async function getClientMentionCandidates(projectId: string): Promise<{ id: string; name: string }[]> {
  const staffIds = await getStaffToNotify(projectId);
  if (staffIds.length === 0) return [];
  const staff = await prisma.user.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } });
  return staff;
}

/** Creates a ClientMessage (text and/or one attachment), notifying the other side of the thread. */
export async function createClientMessage(params: {
  projectId: string;
  projectSlug: string;
  projectName: string;
  clientUserId: string;
  senderId: string;
  senderName: string;
  fromClient: boolean;
  body: string;
  attachment?: { kind: AttachmentKind; storagePath: string; filename: string; mimeType: string; sizeBytes: number };
}): Promise<ClientChatMessage> {
  let mentionedUserIds: string[] = [];
  if (params.fromClient && params.body) {
    const candidates = await getClientMentionCandidates(params.projectId);
    mentionedUserIds = extractMentionedUserIds(params.body, candidates);
  }

  const message = await prisma.clientMessage.create({
    data: {
      projectId: params.projectId,
      clientUserId: params.clientUserId,
      senderId: params.senderId,
      body: params.body,
      mentionedUserIds,
      attachments: params.attachment ? { create: [params.attachment] } : undefined,
    },
    include: { sender: true, attachments: true },
  });

  if (params.fromClient) {
    const staffToNotify = mentionedUserIds.length > 0 ? mentionedUserIds : await getStaffToNotify(params.projectId);
    await notifyUsers(
      staffToNotify,
      params.senderId,
      'MENTION',
      `${params.senderName} sent you a message on ${params.projectName}`,
      `/projects/${params.projectSlug}/clients/${params.clientUserId}`
    );
  } else {
    await notifyUsers(
      [params.clientUserId],
      params.senderId,
      'MENTION',
      `${params.senderName} replied on ${params.projectName}`,
      '/business'
    );
  }

  return serializeClientMessage(message);
}
