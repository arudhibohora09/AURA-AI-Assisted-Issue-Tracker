import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isBusinessTeam } from '@/lib/leadTypes';
import { clientForDeskById } from '@/lib/clientDesk';
import { createClientMessage, serializeClientMessage } from '@/lib/clientChat';

/** GET the conversation with a client, POST a reply. `id` is the client's profile id. Business development only. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid request' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isBusinessTeam(user.role)) return res.status(403).json({ error: 'Only the business development team talks to clients' });

  const profile = await clientForDeskById(user, id);
  if (!profile) return res.status(404).json({ error: 'Client not found' });

  if (req.method === 'GET') {
    const messages = await prisma.clientMessage.findMany({
      where: { projectId: profile.projectId, clientUserId: profile.userId },
      orderBy: { createdAt: 'asc' },
      include: { sender: true, attachments: true },
    });
    return res.status(200).json({ messages: messages.map(serializeClientMessage) });
  }

  if (req.method === 'POST') {
    const { body } = req.body ?? {};
    if (typeof body !== 'string' || !body.trim()) return res.status(400).json({ error: 'body is required' });
    const message = await createClientMessage({
      projectId: profile.projectId,
      projectSlug: profile.project.slug,
      projectName: profile.project.name,
      clientUserId: profile.userId,
      senderId: user.id,
      senderName: user.name,
      fromClient: false,
      body: body.trim(),
    });
    return res.status(201).json({ message });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
