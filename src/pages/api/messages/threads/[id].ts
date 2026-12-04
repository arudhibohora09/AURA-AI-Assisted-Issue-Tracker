import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { notifyUsers } from '@/lib/notify';
import { canDirectMessage, DIRECT_MESSAGE_INCLUDE, markRead, otherId, serializeDirectMessage, threadFor, touchThread } from '@/lib/direct';

/** GET a direct conversation (and mark it read), POST a text message to it. Only its two people can open it. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid conversation' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canDirectMessage(user)) return res.status(403).json({ error: 'Only the business development team can use messages' });

  const thread = await threadFor(user.id, id);
  if (!thread) return res.status(404).json({ error: 'Conversation not found' });

  if (req.method === 'GET') {
    const [rows, other] = await Promise.all([
      prisma.directMessage.findMany({ where: { threadId: thread.id }, orderBy: { createdAt: 'asc' }, take: 300, include: DIRECT_MESSAGE_INCLUDE }),
      prisma.user.findUnique({ where: { id: otherId(thread, user.id) }, select: { id: true, name: true, role: true } }),
    ]);
    await markRead(thread, user.id);
    return res.status(200).json({ other, messages: rows.map((r) => serializeDirectMessage(user.id, r)) });
  }

  if (req.method === 'POST') {
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    if (!body) return res.status(400).json({ error: 'Write a message first' });
    if (body.length > 4000) return res.status(400).json({ error: 'That message is too long' });

    const message = await prisma.directMessage.create({ data: { threadId: thread.id, senderId: user.id, body }, include: DIRECT_MESSAGE_INCLUDE });
    await touchThread(thread, user.id, message.createdAt);
    await notifyUsers([otherId(thread, user.id)], user.id, 'MENTION', `${user.name}: ${body.slice(0, 80)}`, `/messages?thread=${thread.id}`);
    return res.status(201).json({ message: serializeDirectMessage(user.id, message) });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
