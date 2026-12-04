import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { BUSINESS_TEAM_ROLES, isBusinessManager } from '@/lib/leadTypes';

/** PATCH { ownerId } — the business manager hands a client to a different team member. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid client id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isBusinessManager(user.role)) return res.status(403).json({ error: 'Only the business manager can reassign clients' });

  if (!(await prisma.clientProfile.findUnique({ where: { id } }))) return res.status(404).json({ error: 'Client not found' });

  const { ownerId } = req.body ?? {};
  if (typeof ownerId !== 'string' || !ownerId) return res.status(400).json({ error: 'Choose an owner' });
  const owner = await prisma.user.findFirst({ where: { id: ownerId, isActive: true, role: { in: [...BUSINESS_TEAM_ROLES] } } });
  if (!owner) return res.status(400).json({ error: 'Owner must be an active business development team member' });

  await prisma.clientProfile.update({ where: { id }, data: { ownerId: owner.id } });
  return res.status(200).json({ ownerId: owner.id, ownerName: owner.name });
}
