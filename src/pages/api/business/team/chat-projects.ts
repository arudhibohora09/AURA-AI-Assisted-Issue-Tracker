import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isBusinessManager, isBusinessTeam } from '@/lib/leadTypes';

/** The projects whose developer thread this business development person can open: all for managers, otherwise their assigned projects and those with clients they own. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isBusinessTeam(user.role)) return res.status(403).json({ error: 'Not allowed' });

  const projects = await prisma.project.findMany({
    where: isBusinessManager(user.role) ? {} : { OR: [{ businessMembers: { some: { userId: user.id } } }, { clientProfiles: { some: { ownerId: user.id } } }] },
    orderBy: { name: 'asc' },
    select: { slug: true, name: true },
  });
  return res.status(200).json({ projects });
}
