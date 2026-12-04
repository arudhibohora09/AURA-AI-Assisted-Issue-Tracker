import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { createClientMessage, getClientMentionCandidates, serializeClientMessage } from '@/lib/clientChat';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (user.role !== 'CLIENT') {
    return res.status(403).json({ error: 'This endpoint is for business accounts only' });
  }

  const profile = await prisma.clientProfile.findUnique({ where: { userId: user.id }, include: { project: true } });
  if (!profile) {
    return res.status(404).json({ error: 'No business profile is set up for this account yet' });
  }

  if (req.method === 'GET') {
    const messages = await prisma.clientMessage.findMany({
      where: { projectId: profile.projectId, clientUserId: user.id },
      orderBy: { createdAt: 'asc' },
      include: { sender: true, attachments: true },
    });
    const mentionCandidates = await getClientMentionCandidates(profile.projectId, user.id);
    return res.status(200).json({ messages: messages.map(serializeClientMessage), mentionCandidates });
  }

  if (req.method === 'POST') {
    const { body } = req.body ?? {};
    if (typeof body !== 'string' || !body.trim()) {
      return res.status(400).json({ error: 'body is required' });
    }

    const message = await createClientMessage({
      projectId: profile.projectId,
      projectSlug: profile.project.slug,
      projectName: profile.project.name,
      clientUserId: user.id,
      senderId: user.id,
      senderName: profile.companyName,
      fromClient: true,
      body: body.trim(),
    });

    return res.status(201).json({ message });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
