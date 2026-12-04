import type { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { notifyUsers } from '@/lib/notify';
import { bdRecipients, deskLink } from '@/lib/clientDesk';
import { STATUS_LABELS } from '@/lib/statusFlow';

/**
 * A ticket that came from a client concern reports back to business development, who relay it to the client.
 * Call after any status change on a ticket (the board, the status API, GitHub automation).
 * Returns true when the ticket belongs to a concern, so callers can skip their own creator notification.
 */
export async function syncConcernAfterStatus(taskId: string, toStatus: TaskStatus, actorId: string, actorName: string): Promise<boolean> {
  const concern = await prisma.clientConcern.findUnique({ where: { taskId }, include: { task: { select: { name: true } }, clientUser: { select: { name: true } } } });
  if (!concern) return false;

  if (toStatus === 'COMPLETED' && concern.status !== 'RESOLVED') {
    await prisma.clientConcern.update({ where: { id: concern.id }, data: { status: 'RESOLVED' } });
  } else if (toStatus !== 'COMPLETED' && concern.status === 'RESOLVED') {
    await prisma.clientConcern.update({ where: { id: concern.id }, data: { status: 'FORWARDED' } });
  }

  const recipients = [...(concern.forwardedById ? [concern.forwardedById] : []), ...(await bdRecipients(concern.projectId, concern.clientUserId))];
  await notifyUsers(
    recipients,
    actorId,
    'STATUS_CHANGE',
    `${actorName} moved the developer ticket for "${concern.subject}" to ${STATUS_LABELS[toStatus]}`,
    await deskLink(concern.clientUserId)
  );
  if (toStatus === 'COMPLETED') {
    await notifyUsers([concern.clientUserId], actorId, 'STATUS_CHANGE', `"${concern.subject}" has been fixed.`, '/business');
  }
  return true;
}
