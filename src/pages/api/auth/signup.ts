import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { passwordProblem } from '@/lib/passwordRules';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { name, username, password } = req.body ?? {};
  if (
    typeof name !== 'string' || !name.trim() ||
    typeof username !== 'string' || !username.trim() ||
    typeof password !== 'string' || !password
  ) {
    return res.status(400).json({ error: 'Name, username, and a password are required' });
  }

  const cleanUsername = username.trim();
  if (/\s/.test(cleanUsername)) return res.status(400).json({ error: 'Usernames cannot contain spaces' });
  const pwProblem = passwordProblem(password);
  if (pwProblem) return res.status(400).json({ error: pwProblem.replace('New password', 'Password') });

  const existing = await prisma.user.findFirst({ where: { email: { equals: cleanUsername, mode: 'insensitive' } } });
  if (existing) {
    return res.status(409).json({ error: 'That username is already taken' });
  }

  const user = await prisma.user.create({
    data: {
      name: name.trim(),
      email: cleanUsername,
      passwordHash: await bcrypt.hash(password, 10),
      role: 'DEVELOPER',
      // New sign-ups wait for an admin to activate them, so they cannot see any project data meanwhile.
      isActive: false,
    },
  });

  return res.status(201).json({ id: user.id, name: user.name, pending: true });
}
