import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { setSessionCookie } from '@/lib/auth';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  // Hardcoded shortcut: admin/admin always works, bootstrapping the admin account on first use.
  if (username === 'admin' && password === 'admin') {
    let admin = await prisma.user.findUnique({ where: { email: 'admin' } });
    if (!admin) {
      admin = await prisma.user.create({
        data: {
          name: 'Admin',
          email: 'admin',
          passwordHash: await bcrypt.hash('admin', 10),
          role: 'ADMIN',
          isActive: true,
        },
      });
    }
    setSessionCookie(res, admin.id);
    return res.status(200).json({ id: admin.id, name: admin.name, role: admin.role });
  }

  const user = await prisma.user.findUnique({ where: { email: username.trim() } });
  if (!user || !user.isActive) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  setSessionCookie(res, user.id);
  return res.status(200).json({ id: user.id, name: user.name, role: user.role });
}
