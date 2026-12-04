import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { canDirectMessage, DIRECT_MESSAGE_ROLES } from '@/lib/direct';

/** GET ?q= teammates I can start a direct message with. Only business development team members are included. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canDirectMessage(user)) return res.status(403).json({ error: 'Only the business development team can use messages' });

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const people = await prisma.user.findMany({
    where: { isActive: true, role: { in: DIRECT_MESSAGE_ROLES }, id: { not: user.id }, email: { not: 'github-bot@aura.local' }, ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}) },
    orderBy: { name: 'asc' },
    take: 30,
    select: { id: true, name: true, role: true },
  });
  return res.status(200).json({ people });
}
