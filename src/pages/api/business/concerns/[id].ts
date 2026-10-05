import type { NextApiRequest, NextApiResponse } from 'next';
import { AttachmentKind, TaskPriority } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';

const URGENCY_TO_PRIORITY: Record<string, TaskPriority> = {
  LOW: 'LOW',
  NORMAL: 'NORMAL',
  HIGH: 'URGENT',
};

type ConcernAttachment = {
  id: string;
  kind: AttachmentKind;
  storagePath: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  caption: string | null;
};

function serialize(c: {
  id: string;
  name: string;
  description: string;
  status: string;
  priority: string;
  createdAt: Date;
  attachments: ConcernAttachment[];
}) {
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    status: c.status,
    priority: c.priority,
    createdAt: c.createdAt.toISOString(),
    attachments: c.attachments.map((a) => ({
      id: a.id,
      kind: a.kind,
      url: `/api/uploads/${a.storagePath}`,
      filename: a.filename,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      caption: a.caption,
    })),
  };
}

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

  const concern = await prisma.task.findUnique({ where: { id } });
  if (!concern || concern.taskType !== 'CLIENT_CONCERN' || concern.createdById !== user.id) {
    return res.status(404).json({ error: 'Concern not found' });
  }

  if (req.method === 'PATCH') {
    const { subject, description, urgency } = req.body ?? {};
    if (typeof subject !== 'string' || !subject.trim() || typeof description !== 'string' || !description.trim()) {
      return res.status(400).json({ error: 'Subject and description are required' });
    }
    const priority = URGENCY_TO_PRIORITY[typeof urgency === 'string' ? urgency : 'NORMAL'] ?? 'NORMAL';

    const updated = await prisma.task.update({
      where: { id },
      data: { name: subject.trim(), description: description.trim(), priority },
      include: { attachments: true },
    });

    return res.status(200).json({ concern: serialize(updated) });
  }

  res.setHeader('Allow', 'PATCH');
  return res.status(405).json({ error: 'Method not allowed' });
}
