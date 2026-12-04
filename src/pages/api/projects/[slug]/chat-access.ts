import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';

/** GET whether the signed-in person is a lead of this project (admins and project managers count), which decides which chats they get. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { slug } = req.query;
  if (typeof slug !== 'string') return res.status(400).json({ error: 'Invalid project slug' });
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  const project = await prisma.project.findUnique({ where: { slug }, select: { id: true } });
  if (!project) return res.status(404).json({ error: 'Project not found' });

  if (user.role === 'ADMIN' || user.role === 'PROJECT_MANAGER') return res.status(200).json({ isLead: true });
  const membership = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: project.id, userId: user.id } }, select: { role: true } });
  return res.status(200).json({ isLead: membership?.role === 'LEAD' });
}
