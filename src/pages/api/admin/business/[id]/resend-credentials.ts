import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { generateTemporaryPassword } from '@/lib/passwords';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid id' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Only admins can manage the business directory' });
  }

  const profile = await prisma.clientProfile.findUnique({ where: { id }, include: { user: true } });
  if (!profile) {
    return res.status(404).json({ error: 'Client not found' });
  }

  const temporaryPassword = generateTemporaryPassword();
  await prisma.user.update({
    where: { id: profile.userId },
    data: { passwordHash: await bcrypt.hash(temporaryPassword, 10) },
  });

  return res.status(200).json({
    contactName: profile.user.name,
    email: profile.user.email,
    temporaryPassword,
  });
}
