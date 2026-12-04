import type { NextApiRequest, NextApiResponse } from 'next';
import { parseAndMirror } from '@/lib/storage';
import { randomUUID } from 'crypto';
import { mkdir } from 'fs/promises';
import path from 'path';
import formidable from 'formidable';
import type { AttachmentKind } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { UPLOADS_DIR } from '@/lib/chat';

export const config = {
  api: { bodyParser: false },
};

const MAX_TASK_ATTACHMENT_BYTES = 200 * 1024 * 1024;

const KIND_BY_FIELD: Record<string, AttachmentKind> = {
  image: 'IMAGE',
  video: 'VIDEO',
  audio: 'AUDIO',
  voice: 'VOICE',
  file: 'FILE',
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { id } = req.query;
  if (typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid task id' });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  // Staff can attach to anything; a client account may only attach to a concern they raised themselves.
  if (!isStaff(user.role)) {
    if (task.taskType !== 'CLIENT_CONCERN' || task.createdById !== user.id) {
      return res.status(403).json({ error: 'Not allowed' });
    }
  }

  const dir = path.join(UPLOADS_DIR, task.projectId, 'tasks', task.id);
  await mkdir(dir, { recursive: true });

  const form = formidable({
    uploadDir: dir,
    maxFileSize: MAX_TASK_ATTACHMENT_BYTES,
    filename: (_name, ext, part) => `${randomUUID()}${ext || path.extname(part.originalFilename || '')}`,
  });

  let fields: formidable.Fields;
  let files: formidable.Files;
  try {
    [fields, files] = await parseAndMirror(form, req);
  } catch {
    return res.status(400).json({ error: 'Upload failed — file may be too large (200MB max)' });
  }

  const kindField = Object.keys(KIND_BY_FIELD).find((key) => files[key]);
  const uploaded = kindField ? files[kindField]?.[0] : undefined;
  if (!kindField || !uploaded) {
    return res.status(400).json({ error: 'No file found' });
  }

  const captionValue = Array.isArray(fields.caption) ? fields.caption[0] : fields.caption;
  const caption = captionValue?.trim() || null;

  const storagePath = `${task.projectId}/tasks/${task.id}/${path.basename(uploaded.filepath)}`;
  const attachment = await prisma.taskAttachment.create({
    data: {
      taskId: task.id,
      kind: KIND_BY_FIELD[kindField],
      storagePath,
      filename: uploaded.originalFilename || path.basename(uploaded.filepath),
      mimeType: uploaded.mimetype || 'application/octet-stream',
      sizeBytes: uploaded.size,
      caption,
    },
  });

  return res.status(201).json({
    attachment: {
      id: attachment.id,
      kind: attachment.kind,
      url: `/api/uploads/${storagePath}`,
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
      caption: attachment.caption,
    },
  });
}
