import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { canManageLeads } from '@/lib/leadTypes';
import { passwordProblem } from '@/lib/passwordRules';

/** PATCH { current, next } — a business development member changes their own password. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canManageLeads(user.role)) return res.status(403).json({ error: 'Only business development accounts can use this' });

  const { current, next } = req.body ?? {};
  if (typeof current !== 'string' || typeof next !== 'string') return res.status(400).json({ error: 'Current and new password are required' });
  if (!(await bcrypt.compare(current, user.passwordHash))) return res.status(400).json({ error: 'Current password is wrong' });
  const problem = passwordProblem(next);
  if (problem) return res.status(400).json({ error: problem });

  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 10) } });
  return res.status(200).json({ ok: true });
}
