import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { extractMentionedUserIds } from '@/lib/mentions';
import { notifyUsers } from '@/lib/notify';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { slug } = req.query;
  if (typeof slug !== 'string') {
    return res.status(400).json({ error: 'Invalid project slug' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }

  if (req.method === 'GET') {
    const messages = await prisma.projectMessage.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: 'asc' },
      take: 100,
      include: { author: true },
    });

    return res.status(200).json({
      messages: messages.map((m) => ({
        id: m.id,
        body: m.body,
        mentionedUserIds: m.mentionedUserIds,
        createdAt: m.createdAt.toISOString(),
        authorId: m.authorId,
        authorName: m.author.name,
      })),
    });
  }

  if (req.method === 'POST') {
    const { body } = req.body ?? {};
    if (typeof body !== 'string' || !body.trim()) {
      return res.status(400).json({ error: 'body is required' });
    }

    const activeUsers = await prisma.user.findMany({ where: { isActive: true } });
    const mentionedUserIds = extractMentionedUserIds(body, activeUsers);

    const message = await prisma.projectMessage.create({
      data: { projectId: project.id, authorId: user.id, body: body.trim(), mentionedUserIds },
      include: { author: true },
    });

    await notifyUsers(
      mentionedUserIds,
      user.id,
      'MENTION',
      `${user.name} mentioned you in ${project.name} chat`,
      `/projects/${project.slug}/chat`
    );

    return res.status(201).json({
      message: {
        id: message.id,
        body: message.body,
        mentionedUserIds: message.mentionedUserIds,
        createdAt: message.createdAt.toISOString(),
        authorId: message.authorId,
        authorName: message.author.name,
      },
    });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
