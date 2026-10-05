import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { slug } = req.query;
  if (typeof slug !== 'string') {
    return res.status(400).json({ error: 'Invalid project slug' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (!isStaff(user.role)) {
    return res.status(403).json({ error: 'Not available for business accounts' });
  }

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }

  const profiles = await prisma.clientProfile.findMany({
    where: { projectId: project.id },
    include: { user: true },
    orderBy: { createdAt: 'asc' },
  });

  const clients = await Promise.all(
    profiles.map(async (p) => {
      const lastMessage = await prisma.clientMessage.findFirst({
        where: { projectId: project.id, clientUserId: p.userId },
        orderBy: { createdAt: 'desc' },
      });
      // The staff side has no persisted read-cursor, so "unread" is derived: every
      // client message sent since the last staff reply (or all of them, if staff
      // never replied) counts toward the badge shown on that client's chat head.
      const lastStaffMessage = await prisma.clientMessage.findFirst({
        where: { projectId: project.id, clientUserId: p.userId, senderId: { not: p.userId } },
        orderBy: { createdAt: 'desc' },
      });
      const unreadCount = await prisma.clientMessage.count({
        where: {
          projectId: project.id,
          clientUserId: p.userId,
          senderId: p.userId,
          ...(lastStaffMessage ? { createdAt: { gt: lastStaffMessage.createdAt } } : {}),
        },
      });
      return {
        userId: p.userId,
        companyName: p.companyName,
        contactName: p.user.name,
        lastMessage: lastMessage?.body ?? null,
        lastMessageAt: lastMessage?.createdAt.toISOString() ?? null,
        needsReply: Boolean(lastMessage && lastMessage.senderId === p.userId),
        unreadCount,
      };
    })
  );

  return res.status(200).json({ clients });
}
