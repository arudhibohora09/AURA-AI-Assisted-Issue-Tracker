import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { UserRole } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { generateTemporaryPassword } from '@/lib/passwords';

// CLIENT accounts must go through /api/admin/business, which sets up the
// required ClientProfile (company + project) atomically with the account.
const STAFF_ROLES = new Set<string>(Object.values(UserRole).filter((r) => r !== 'CLIENT'));

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Only admins can manage users' });
  }

  if (req.method === 'GET') {
    const users = await prisma.user.findMany({ where: { role: { not: 'CLIENT' } }, orderBy: { name: 'asc' } });
    return res.status(200).json({
      users: users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, isActive: u.isActive })),
    });
  }

  if (req.method === 'POST') {
    const { name, email, role } = req.body ?? {};
    if (
      typeof name !== 'string' || !name.trim() ||
      typeof email !== 'string' || !email.trim() ||
      typeof role !== 'string' || !STAFF_ROLES.has(role)
    ) {
      return res.status(400).json({ error: 'Name, email, and a valid role are required' });
    }

    const existing = await prisma.user.findFirst({ where: { email: { equals: email.trim(), mode: 'insensitive' } } });
    if (existing) {
      return res.status(409).json({ error: 'A user with that email already exists' });
    }

    const temporaryPassword = generateTemporaryPassword();
    const created = await prisma.user.create({
      data: {
        name: name.trim(),
        email: email.trim(),
        passwordHash: await bcrypt.hash(temporaryPassword, 10),
        role: role as UserRole,
        isActive: true,
      },
    });

    return res.status(201).json({
      user: { id: created.id, name: created.name, email: created.email, role: created.role, isActive: created.isActive },
      temporaryPassword,
    });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
