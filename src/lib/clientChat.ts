import type { AttachmentKind } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { extractMentionedUserIds } from '@/lib/mentions';
import { notifyUsers } from '@/lib/notify';
import { bdRecipients, deskLink } from '@/lib/clientDesk';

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

/** Who the client may @mention in their thread: the business development people who look after them. */
export async function getClientMentionCandidates(projectId: string, clientUserId: string): Promise<{ id: string; name: string }[]> {
  const ids = await bdRecipients(projectId, clientUserId);
  if (ids.length === 0) return [];
  return prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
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
    const candidates = await getClientMentionCandidates(params.projectId, params.clientUserId);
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
    const staffToNotify = mentionedUserIds.length > 0 ? mentionedUserIds : await bdRecipients(params.projectId, params.clientUserId);
    await notifyUsers(
      staffToNotify,
      params.senderId,
      'MENTION',
      `${params.senderName} sent you a message on ${params.projectName}`,
      await deskLink(params.clientUserId)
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
