import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isBusinessManager } from '@/lib/leadTypes';

/** POST { userIds } — sets which business development members work on a project. Manager only. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid project id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isBusinessManager(user.role)) return res.status(403).json({ error: 'Only the business manager can assign people to a project' });

  if (!(await prisma.project.findUnique({ where: { id } }))) return res.status(404).json({ error: 'Project not found' });

  const { userIds } = req.body ?? {};
  if (!Array.isArray(userIds)) return res.status(400).json({ error: 'userIds must be a list' });
  const wanted = [...new Set(userIds.filter((u): u is string => typeof u === 'string'))];
  const valid = await prisma.user.findMany({ where: { id: { in: wanted }, isActive: true, role: 'SALES' }, select: { id: true } });
  if (valid.length !== wanted.length) return res.status(400).json({ error: 'Only active business development members can be assigned' });

  await prisma.$transaction([
    prisma.projectBusinessMember.deleteMany({ where: { projectId: id, userId: { notIn: wanted } } }),
    prisma.projectBusinessMember.createMany({ data: wanted.map((userId) => ({ projectId: id, userId })), skipDuplicates: true }),
  ]);
  return res.status(200).json({ userIds: wanted });
}
