import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { canReplyToClient, createClientMessage, serializeClientMessage } from '@/lib/clientChat';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { slug, clientUserId } = req.query;
  if (typeof slug !== 'string' || typeof clientUserId !== 'string') {
    return res.status(400).json({ error: 'Invalid request' });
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

  const profile = await prisma.clientProfile.findFirst({ where: { userId: clientUserId, projectId: project.id } });
  if (!profile) {
    return res.status(404).json({ error: 'Client not found on this project' });
  }

  if (req.method === 'GET') {
    const messages = await prisma.clientMessage.findMany({
      where: { projectId: project.id, clientUserId },
      orderBy: { createdAt: 'asc' },
      include: { sender: true, attachments: true },
    });
    const canReply = await canReplyToClient(user.id, user.role, project.id);
    return res.status(200).json({ messages: messages.map(serializeClientMessage), canReply });
  }

  if (req.method === 'POST') {
    const { body } = req.body ?? {};
    if (typeof body !== 'string' || !body.trim()) {
      return res.status(400).json({ error: 'body is required' });
    }

    const canReply = await canReplyToClient(user.id, user.role, project.id);
    if (!canReply) {
      return res.status(403).json({ error: 'Only the project lead can reply to client messages' });
    }

    const message = await createClientMessage({
      projectId: project.id,
      projectSlug: project.slug,
      projectName: project.name,
      clientUserId,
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
