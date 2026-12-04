import { createHmac } from 'crypto';
import path from 'path';
import type { AttachmentKind } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { extractMentionedUserIds } from '@/lib/mentions';
import { notifyUsers } from '@/lib/notify';

export type ChatUser = { id: string; name: string };

export const UPLOADS_DIR = path.join(process.cwd(), 'uploads');
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET is not set. Add it to your .env file.');
  return secret;
}

export async function getProjectMembers(projectId: string): Promise<ChatUser[]> {
  const members = await prisma.projectMember.findMany({
    where: { projectId },
    include: { user: true },
  });
  return members.map((m) => ({ id: m.user.id, name: m.user.name }));
}

/** Roster if one is configured, otherwise every active user (legacy fallback). */
export async function getMentionCandidates(projectId: string): Promise<ChatUser[]> {
  const members = await getProjectMembers(projectId);
  if (members.length > 0) return members;
  const activeUsers = await prisma.user.findMany({ where: { isActive: true, role: { not: 'CLIENT' } } });
  return activeUsers.map((u) => ({ id: u.id, name: u.name }));
}

export class ProjectAccessError extends Error {}

/** Once a project has any roster members, only they may access its chat; empty roster = open to all active users. */
export async function assertProjectAccess(projectId: string, userId: string): Promise<void> {
  const memberCount = await prisma.projectMember.count({ where: { projectId } });
  if (memberCount === 0) return;
  const membership = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
  });
  if (!membership) throw new ProjectAccessError('Not a member of this project');
}

const SOCKET_TOKEN_TTL_MS = 5 * 60 * 1000;

export function signSocketToken(projectId: string, userId: string): string {
  const exp = Date.now() + SOCKET_TOKEN_TTL_MS;
  const payload = `${projectId}.${userId}.${exp}`;
  const signature = createHmac('sha256', getSessionSecret()).update(payload).digest('hex');
  return `${payload}.${signature}`;
}

export async function broadcastToProject(projectId: string, event: string, payload: unknown): Promise<void> {
  const secret = process.env.INTERNAL_RELAY_SECRET;
  if (!secret) return;
  // On a host where the chat server is its own service, SOCKET_INTERNAL_URL points at it.
  const socketUrl = process.env.SOCKET_INTERNAL_URL || `http://localhost:${process.env.SOCKET_PORT || 4001}`;
  try {
    await fetch(`${socketUrl}/internal/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-secret': secret },
      body: JSON.stringify({ projectId, event, payload }),
      // A sleeping or slow chat server must never hold up the request that triggered the broadcast.
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // socket server may be down — the client's polling fallback will pick this up
  }
}

export type SerializedAttachment = {
  id: string;
  kind: AttachmentKind;
  url: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
};

export type SerializedMessage = {
  id: string;
  body: string;
  mentionedUserIds: string[];
  createdAt: string;
  authorId: string;
  authorName: string;
  attachments: SerializedAttachment[];
};

type MessageWithRelations = {
  id: string;
  body: string;
  mentionedUserIds: string[];
  createdAt: Date;
  authorId: string;
  author: { name: string };
  attachments: {
    id: string;
    kind: AttachmentKind;
    storagePath: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  }[];
};

export function serializeMessage(message: MessageWithRelations): SerializedMessage {
  return {
    id: message.id,
    body: message.body,
    mentionedUserIds: message.mentionedUserIds,
    createdAt: message.createdAt.toISOString(),
    authorId: message.authorId,
    authorName: message.author.name,
    attachments: message.attachments.map((a) => ({
      id: a.id,
      kind: a.kind,
      url: `/api/uploads/${a.storagePath}`,
      filename: a.filename,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
    })),
  };
}

export async function createProjectMessage(params: {
  projectId: string;
  projectSlug: string;
  projectName: string;
  authorId: string;
  authorName: string;
  body: string;
  attachment?: { kind: AttachmentKind; storagePath: string; filename: string; mimeType: string; sizeBytes: number };
}): Promise<SerializedMessage> {
  const mentionCandidates = await getMentionCandidates(params.projectId);
  const mentionedUserIds = extractMentionedUserIds(params.body, mentionCandidates);

  const message = await prisma.projectMessage.create({
    data: {
      projectId: params.projectId,
      authorId: params.authorId,
      body: params.body,
      mentionedUserIds,
      attachments: params.attachment ? { create: [params.attachment] } : undefined,
    },
    include: { author: true, attachments: true },
  });

  await notifyUsers(
    mentionedUserIds,
    params.authorId,
    'MENTION',
    `${params.authorName} mentioned you in ${params.projectName} chat`,
    `/projects/${params.projectSlug}/chat`
  );

  const serialized = serializeMessage(message);
  await broadcastToProject(params.projectId, 'new-message', serialized);
  return serialized;
}
