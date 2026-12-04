import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isBusinessManager } from '@/lib/leadTypes';
import { generateTemporaryPassword } from '@/lib/passwords';

/** POST { action: 'reset' | 'activate' | 'deactivate' } on a team member. A manager acts on members; an admin on members and managers. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid member id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isBusinessManager(user.role)) return res.status(403).json({ error: 'Only the business manager or an admin can manage team members' });

  const target = await prisma.user.findUnique({ where: { id } });
  const allowed = user.role === 'ADMIN' ? ['SALES', 'BUSINESS_MANAGER'] : ['SALES'];
  if (!target || !allowed.includes(target.role)) return res.status(404).json({ error: 'Team member not found' });

  const { action } = req.body ?? {};

  if (action === 'reset') {
    const temporaryPassword = generateTemporaryPassword();
    await prisma.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(temporaryPassword, 10) } });
    return res.status(200).json({ temporaryPassword });
  }
  if (action === 'activate' || action === 'deactivate') {
    if (target.id === user.id) return res.status(400).json({ error: "You can't deactivate your own account" });
    await prisma.user.update({ where: { id }, data: { isActive: action === 'activate' } });
    return res.status(200).json({ isActive: action === 'activate' });
  }
  return res.status(400).json({ error: 'action must be "reset", "activate" or "deactivate"' });
}
