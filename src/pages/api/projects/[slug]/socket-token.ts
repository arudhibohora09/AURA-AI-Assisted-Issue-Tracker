import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { assertProjectAccess, signSocketToken, ProjectAccessError } from '@/lib/chat';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { slug } = req.query;
  if (typeof slug !== 'string') {
    return res.status(400).json({ error: 'Invalid project slug' });
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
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

  return res.status(200).json({
    token: signSocketToken(project.id, user.id),
    socketUrl: process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4001',
  });
}
