import { NotificationType } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export async function notifyUsers(
  recipientIds: string[],
  actorId: string,
  type: NotificationType,
  message: string,
  link: string
) {
  const uniqueRecipients = [...new Set(recipientIds)].filter((id) => id !== actorId);
  if (uniqueRecipients.length === 0) return;

  await prisma.notification.createMany({
    data: uniqueRecipients.map((userId) => ({ userId, type, message, link })),
  });
}
