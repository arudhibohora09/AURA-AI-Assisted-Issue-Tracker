import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid subtask id' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const { isDone } = req.body ?? {};
  if (typeof isDone !== 'boolean') {
    return res.status(400).json({ error: 'isDone must be a boolean' });
  }

  const existing = await prisma.subtask.findUnique({ where: { id } });
  if (!existing) {
    return res.status(404).json({ error: 'Subtask not found' });
  }

  const subtask = await prisma.subtask.update({ where: { id }, data: { isDone } });
  return res.status(200).json({ subtask });
}
