import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { setSessionCookie } from '@/lib/auth';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { name, username, password } = req.body ?? {};
  if (
    typeof name !== 'string' || !name.trim() ||
    typeof username !== 'string' || !username.trim() ||
    typeof password !== 'string' || password.length < 4
  ) {
    return res.status(400).json({ error: 'Name, username, and a password (4+ characters) are required' });
  }

  const existing = await prisma.user.findUnique({ where: { email: username.trim() } });
  if (existing) {
    return res.status(409).json({ error: 'That username is already taken' });
  }

  const user = await prisma.user.create({
    data: {
      name: name.trim(),
      email: username.trim(),
      passwordHash: await bcrypt.hash(password, 10),
      role: 'DEVELOPER',
      isActive: true,
    },
  });

  setSessionCookie(res, user.id);
  return res.status(201).json({ id: user.id, name: user.name, role: user.role });
}
