import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isBusinessManager } from '@/lib/leadTypes';
import { generateTemporaryPassword } from '@/lib/passwords';

/**
 * POST { name, email, role? } — adds a business development account.
 * The business manager adds members (SALES); only an admin can add another manager (BUSINESS_MANAGER).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isBusinessManager(user.role)) return res.status(403).json({ error: 'Only the business manager or an admin can add team members' });

  const { name, email, role } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.trim()) return res.status(400).json({ error: 'Name and email are required' });
  const newRole = role === 'BUSINESS_MANAGER' ? 'BUSINESS_MANAGER' : 'SALES';
  if (newRole === 'BUSINESS_MANAGER' && user.role !== 'ADMIN') return res.status(403).json({ error: 'Only an admin can add a business manager' });

  if (await prisma.user.findUnique({ where: { email: email.trim() } })) return res.status(409).json({ error: 'A user with that email already exists' });

  const temporaryPassword = generateTemporaryPassword();
  const created = await prisma.user.create({
    data: { name: name.trim(), email: email.trim(), passwordHash: await bcrypt.hash(temporaryPassword, 10), role: newRole, isActive: true },
  });

  return res.status(201).json({ user: { id: created.id, name: created.name, email: created.email, role: created.role, isActive: created.isActive }, temporaryPassword });
}
