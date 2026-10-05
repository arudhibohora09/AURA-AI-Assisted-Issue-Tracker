import type { NextApiRequest, NextApiResponse } from 'next';
import { createReadStream } from 'fs';
import { stat } from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { assertProjectAccess, UPLOADS_DIR, ProjectAccessError } from '@/lib/chat';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const segments = req.query.path;
  const parts = Array.isArray(segments) ? segments : typeof segments === 'string' ? [segments] : [];
  if (parts.length < 2 || parts.some((p) => p.includes('..'))) {
    return res.status(400).json({ error: 'Invalid path' });
  }

  const [projectId, ...rest] = parts;
  const resolved = path.join(UPLOADS_DIR, projectId, ...rest);
  if (!resolved.startsWith(path.join(UPLOADS_DIR, projectId))) {
    return res.status(400).json({ error: 'Invalid path' });
  }

  const storagePath = parts.join('/');

  const projectMessageAttachment = await prisma.messageAttachment.findFirst({ where: { storagePath } });
  const taskAttachment = projectMessageAttachment ? null : await prisma.taskAttachment.findFirst({ where: { storagePath } });
  const clientMessageAttachment =
    projectMessageAttachment || taskAttachment
      ? null
      : await prisma.clientMessageAttachment.findFirst({ where: { storagePath }, include: { message: true } });

  const attachment = projectMessageAttachment ?? taskAttachment ?? clientMessageAttachment;
  if (!attachment) {
    return res.status(404).json({ error: 'Not found' });
  }

  if (isStaff(user.role)) {
    try {
      await assertProjectAccess(projectId, user.id);
    } catch (err) {
      if (err instanceof ProjectAccessError) {
        return res.status(403).json({ error: 'You are not a member of this project' });
      }
      throw err;
    }
  } else if (taskAttachment) {
    // Client accounts may only view task attachments on a concern they raised themselves.
    const task = await prisma.task.findUnique({ where: { id: taskAttachment.taskId } });
    if (!task || task.taskType !== 'CLIENT_CONCERN' || task.createdById !== user.id) {
      return res.status(403).json({ error: 'Not allowed' });
    }
  } else if (clientMessageAttachment) {
    // Client accounts may only view attachments in their own 1:1 thread.
    if (clientMessageAttachment.message.clientUserId !== user.id) {
      return res.status(403).json({ error: 'Not allowed' });
    }
  } else {
    return res.status(403).json({ error: 'Not allowed' });
  }

  let fileStat;
  try {
    fileStat = await stat(resolved);
  } catch {
    return res.status(404).json({ error: 'Not found' });
  }

  res.setHeader('Content-Type', attachment.mimeType);
  res.setHeader('Content-Length', fileStat.size);
  if (attachment.kind === 'FILE') {
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(attachment.filename)}"`);
  }
  createReadStream(resolved).pipe(res);
}
