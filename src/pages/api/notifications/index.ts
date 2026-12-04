import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { ensureReminders } from '@/lib/reminders';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  try {
    await ensureReminders(user);
  } catch (err) {
    console.error('Failed to generate sprint reminders', err);
  }

  // Drop notifications that point at a client record that has since been deleted (they would open a 404).
  const clientLink = /^\/business\/team\/clients\/([^/?#]+)$/;
  const linked = await prisma.notification.findMany({ where: { userId: user.id, link: { startsWith: '/business/team/clients/' } }, select: { id: true, link: true } });
  const ids = [...new Set(linked.map((n) => clientLink.exec(n.link)?.[1]).filter((x): x is string => !!x))];
  if (ids.length > 0) {
    const alive = new Set((await prisma.clientProfile.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((p) => p.id));
    const dead = linked.filter((n) => { const id = clientLink.exec(n.link)?.[1]; return id && !alive.has(id); }).map((n) => n.id);
    if (dead.length > 0) await prisma.notification.deleteMany({ where: { id: { in: dead } } });
  }

  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
    prisma.notification.count({ where: { userId: user.id, isRead: false } }),
  ]);

  return res.status(200).json({
    unreadCount,
    notifications: notifications.map((n) => ({
      id: n.id,
      type: n.type,
      message: n.message,
      link: n.link,
      isRead: n.isRead,
      createdAt: n.createdAt.toISOString(),
    })),
  });
}
