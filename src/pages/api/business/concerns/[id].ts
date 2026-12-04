import type { NextApiRequest, NextApiResponse } from 'next';
import type { TaskPriority } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { serializeConcern } from '@/lib/clientDesk';

const URGENCY_TO_PRIORITY: Record<string, TaskPriority> = {
  LOW: 'LOW',
  NORMAL: 'NORMAL',
  HIGH: 'URGENT',
};

/** PATCH { subject, description, urgency }: a client edits their own concern until business development has forwarded it. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { id } = req.query;
  if (typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid concern id' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (user.role !== 'CLIENT' && user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'This endpoint is for business accounts only' });
  }

  const concern = await prisma.clientConcern.findUnique({ where: { id } });
  if (!concern || concern.clientUserId !== user.id) {
    return res.status(404).json({ error: 'Concern not found' });
  }

  if (req.method === 'PATCH') {
    if (concern.status !== 'NEW') {
      return res.status(409).json({ error: 'This concern is already being handled, so it can no longer be edited. Send a message instead.' });
    }
    const { subject, description, urgency } = req.body ?? {};
    if (typeof subject !== 'string' || !subject.trim() || typeof description !== 'string' || !description.trim()) {
      return res.status(400).json({ error: 'Subject and description are required' });
    }
    const priority = URGENCY_TO_PRIORITY[typeof urgency === 'string' ? urgency : 'NORMAL'] ?? 'NORMAL';

    const updated = await prisma.clientConcern.update({
      where: { id },
      data: { subject: subject.trim(), description: description.trim(), priority },
      include: { attachments: true, task: { select: { status: true } } },
    });
    return res.status(200).json({ concern: serializeConcern({ ...updated, status: updated.status }) });
  }

  res.setHeader('Allow', 'PATCH');
  return res.status(405).json({ error: 'Method not allowed' });
}
