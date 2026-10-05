import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { assertProjectAccess, createProjectMessage, getMentionCandidates, serializeMessage, ProjectAccessError } from '@/lib/chat';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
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

  try {
    await assertProjectAccess(project.id, user.id);
  } catch (err) {
    if (err instanceof ProjectAccessError) {
      return res.status(403).json({ error: 'You are not a member of this project' });
    }
    throw err;
  }

  if (req.method === 'GET') {
    const [messages, members] = await Promise.all([
      prisma.projectMessage.findMany({
        where: { projectId: project.id },
        orderBy: { createdAt: 'asc' },
        take: 100,
        include: { author: true, attachments: true },
      }),
      getMentionCandidates(project.id),
    ]);

    return res.status(200).json({ messages: messages.map(serializeMessage), members });
  }

  if (req.method === 'POST') {
    const { body } = req.body ?? {};
    if (typeof body !== 'string' || !body.trim()) {
      return res.status(400).json({ error: 'body is required' });
    }

    const message = await createProjectMessage({
      projectId: project.id,
      projectSlug: project.slug,
      projectName: project.name,
      authorId: user.id,
      authorName: user.name,
      body: body.trim(),
    });

    return res.status(201).json({ message });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
