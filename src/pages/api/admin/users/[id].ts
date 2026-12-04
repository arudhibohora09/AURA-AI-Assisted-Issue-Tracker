import type { NextApiRequest, NextApiResponse } from 'next';
import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';

// CLIENT accounts are managed via /api/admin/business, not this generic staff endpoint.
const STAFF_ROLES = new Set<string>(Object.values(UserRole).filter((r) => r !== 'CLIENT'));

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { id } = req.query;
  if (typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid user id' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Only admins can manage users' });
  }

  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) {
    return res.status(404).json({ error: 'User not found' });
  }
  if (target.role === 'CLIENT') {
    return res.status(400).json({ error: 'Business accounts are managed from the Business Directory, not here.' });
  }

  if (req.method === 'PATCH') {
    const { name, email, role, isActive } = req.body ?? {};
    if (name !== undefined && (typeof name !== 'string' || !name.trim())) {
      return res.status(400).json({ error: 'Invalid name' });
    }
    if (email !== undefined && (typeof email !== 'string' || !email.trim())) {
      return res.status(400).json({ error: 'Invalid email' });
    }
    if (role !== undefined && (typeof role !== 'string' || !STAFF_ROLES.has(role))) {
      return res.status(400).json({ error: 'Invalid role' });
    }
    if (isActive !== undefined && typeof isActive !== 'boolean') {
      return res.status(400).json({ error: 'Invalid isActive value' });
    }
    if (target.id === user.id && isActive === false) {
      return res.status(400).json({ error: "You can't deactivate your own account" });
    }
    if (target.id === user.id && role !== undefined) {
      return res.status(400).json({ error: "You can't change your own role" });
    }

    if (email !== undefined && email.trim() !== target.email) {
      const conflict = await prisma.user.findFirst({ where: { email: { equals: email.trim(), mode: 'insensitive' }, id: { not: target.id } } });
      if (conflict) {
        return res.status(409).json({ error: 'A user with that email already exists' });
      }
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(email !== undefined ? { email: email.trim() } : {}),
        ...(role !== undefined ? { role: role as UserRole } : {}),
        ...(isActive !== undefined ? { isActive } : {}),
      },
    });

    return res.status(200).json({
      user: { id: updated.id, name: updated.name, email: updated.email, role: updated.role, isActive: updated.isActive },
    });
  }

  if (req.method === 'DELETE') {
    if (target.id === user.id) {
      return res.status(400).json({ error: "You can't delete your own account" });
    }
    try {
      await prisma.user.delete({ where: { id } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        return res.status(409).json({
          error: 'This user has created tasks, comments, or messages and can’t be deleted — deactivate them instead.',
        });
      }
      throw err;
    }
    return res.status(204).end();
  }

  res.setHeader('Allow', 'PATCH, DELETE');
  return res.status(405).json({ error: 'Method not allowed' });
}
