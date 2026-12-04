import type { DirectThread, User } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { BUSINESS_TEAM_ROLES } from '@/lib/leadTypes';

/** Direct messages: private conversations between two members of the business development team. */
export const DIRECT_MESSAGE_ROLES = [...BUSINESS_TEAM_ROLES];

export type DirectChatMessage = {
  id: string;
  body: string;
  createdAt: string;
  senderId: string;
  senderName: string;
  mine: boolean;
  attachments: { id: string; kind: string; url: string; filename: string; mimeType: string; sizeBytes: number }[];
};

export type DirectThreadSummary = {
  id: string;
  other: { id: string; name: string; role: string };
  last: { text: string; at: string; mine: boolean } | null;
  unread: number;
};

/** Direct messages are switched off: no page links to them and every route refuses. */
export function canDirectMessage(user: Pick<User, 'role'>): boolean {
  void user;
  return false;
}

/** The pair is stored with the smaller id first, so each pair has exactly one thread. */
export function orderedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

/** The thread, if this person is one of its two participants. */
export async function threadFor(userId: string, threadId: string): Promise<DirectThread | null> {
  const thread = await prisma.directThread.findUnique({ where: { id: threadId } });
  if (!thread || (thread.userAId !== userId && thread.userBId !== userId)) return null;
  return thread;
}

export function otherId(thread: Pick<DirectThread, 'userAId' | 'userBId'>, me: string): string {
  return thread.userAId === me ? thread.userBId : thread.userAId;
}

export const DIRECT_MESSAGE_INCLUDE = { sender: { select: { name: true } }, attachments: true } as const;

export function serializeDirectMessage(
  viewerId: string,
  m: { id: string; body: string; createdAt: Date; senderId: string; sender: { name: string }; attachments: { id: string; kind: string; storagePath: string; filename: string; mimeType: string; sizeBytes: number }[] }
): DirectChatMessage {
  return {
    id: m.id,
    body: m.body,
    createdAt: m.createdAt.toISOString(),
    senderId: m.senderId,
    senderName: m.sender.name,
    mine: m.senderId === viewerId,
    attachments: m.attachments.map((a) => ({ id: a.id, kind: a.kind, url: `/api/uploads/${a.storagePath}`, filename: a.filename, mimeType: a.mimeType, sizeBytes: a.sizeBytes })),
  };
}

/** Sending a message makes the thread newest, and counts as the sender having read everything so far. */
export async function touchThread(thread: DirectThread, senderId: string, at: Date) {
  await prisma.directThread.update({ where: { id: thread.id }, data: { lastMessageAt: at, ...(thread.userAId === senderId ? { userALastReadAt: at } : { userBLastReadAt: at }) } });
}

export async function markRead(thread: DirectThread, me: string) {
  await prisma.directThread.update({ where: { id: thread.id }, data: thread.userAId === me ? { userALastReadAt: new Date() } : { userBLastReadAt: new Date() } });
}

export function previewOf(body: string, attachmentKinds: string[]): string {
  if (body) return body.slice(0, 80);
  const kind = attachmentKinds[0];
  if (!kind) return '';
  return kind === 'IMAGE' ? '🖼️ Photo' : kind === 'VIDEO' ? '🎞️ Video' : kind === 'VOICE' || kind === 'AUDIO' ? '🎙️ Voice note' : '📎 File';
}
