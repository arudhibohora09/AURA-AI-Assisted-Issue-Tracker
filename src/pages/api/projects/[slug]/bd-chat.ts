import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { extractMentionedUserIds } from '@/lib/mentions';
import { BD_MESSAGE_INCLUDE, bdChannelPeople, canUseBdChannel, notifyBdMessage, serializeBdMessage } from '@/lib/bdChannel';

/** GET the project's developer / business development thread (with who can be @mentioned), POST a text message to it. Never visible to clients. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { slug } = req.query;
  if (typeof slug !== 'string') return res.status(400).json({ error: 'Invalid project slug' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (!(await canUseBdChannel(user, project.id))) return res.status(403).json({ error: 'You are not part of this project' });

  if (req.method === 'GET') {
    const [rows, people] = await Promise.all([
      prisma.bdMessage.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' }, take: 300, include: BD_MESSAGE_INCLUDE }),
      bdChannelPeople(project.id),
    ]);
    return res.status(200).json({ messages: rows.map((r) => serializeBdMessage(user.id, r)), people });
  }

  if (req.method === 'POST') {
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    if (!body) return res.status(400).json({ error: 'Write a message first' });
    if (body.length > 4000) return res.status(400).json({ error: 'That message is too long' });

    const mentioned = extractMentionedUserIds(body, (await bdChannelPeople(project.id)).filter((p) => p.id !== user.id));
    const message = await prisma.bdMessage.create({ data: { projectId: project.id, senderId: user.id, body, mentionedUserIds: mentioned }, include: BD_MESSAGE_INCLUDE });
    await notifyBdMessage({ project, sender: user, mentioned, text: body.slice(0, 80) });
    return res.status(201).json({ message: serializeBdMessage(user.id, message) });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
