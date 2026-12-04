import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { canDirectMessage, DIRECT_MESSAGE_ROLES, orderedPair, otherId, previewOf, type DirectThreadSummary } from '@/lib/direct';

/** GET my direct-message conversations (newest first, with unread counts), POST { userId } to open one with a teammate. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canDirectMessage(user)) return res.status(403).json({ error: 'Only the business development team can use messages' });

  if (req.method === 'GET') {
    const threads = await prisma.directThread.findMany({
      where: { OR: [{ userAId: user.id }, { userBId: user.id }], messages: { some: {} } },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
      include: { userA: { select: { id: true, name: true, role: true } }, userB: { select: { id: true, name: true, role: true } } },
    });

    const summaries: DirectThreadSummary[] = await Promise.all(
      threads.map(async (t) => {
        const readAt = t.userAId === user.id ? t.userALastReadAt : t.userBLastReadAt;
        const [last, unread] = await Promise.all([
          prisma.directMessage.findFirst({ where: { threadId: t.id }, orderBy: { createdAt: 'desc' }, include: { attachments: { select: { kind: true } } } }),
          prisma.directMessage.count({ where: { threadId: t.id, senderId: { not: user.id }, ...(readAt ? { createdAt: { gt: readAt } } : {}) } }),
        ]);
        return {
          id: t.id,
          other: t.userAId === user.id ? t.userB : t.userA,
          last: last ? { text: previewOf(last.body, last.attachments.map((a) => a.kind)), at: last.createdAt.toISOString(), mine: last.senderId === user.id } : null,
          unread,
        };
      })
    );
    return res.status(200).json({ threads: summaries, unread: summaries.reduce((n, t) => n + t.unread, 0) });
  }

  if (req.method === 'POST') {
    const userId = typeof req.body?.userId === 'string' ? req.body.userId : '';
    if (!userId || userId === user.id) return res.status(400).json({ error: 'Pick a teammate to message' });
    const target = await prisma.user.findFirst({ where: { id: userId, isActive: true, role: { in: DIRECT_MESSAGE_ROLES } }, select: { id: true, name: true, role: true } });
    if (!target) return res.status(404).json({ error: 'That person cannot be messaged' });

    const [a, b] = orderedPair(user.id, target.id);
    const thread = await prisma.directThread.upsert({ where: { userAId_userBId: { userAId: a, userBId: b } }, update: {}, create: { userAId: a, userBId: b } });
    return res.status(200).json({ thread: { id: thread.id, other: target } });
  }

  void otherId;
  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
