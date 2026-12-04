import type { NextApiRequest, NextApiResponse } from 'next';
import { parseAndMirror } from '@/lib/storage';
import { randomUUID } from 'crypto';
import { mkdir } from 'fs/promises';
import path from 'path';
import formidable from 'formidable';
import type { AttachmentKind } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { UPLOADS_DIR } from '@/lib/chat';
import { serializeConcernAttachment } from '@/lib/clientDesk';

export const config = { api: { bodyParser: false } };

const MAX_TASK_ATTACHMENT_BYTES = 200 * 1024 * 1024;

const KIND_BY_FIELD: Record<string, AttachmentKind> = { image: 'IMAGE', video: 'VIDEO', audio: 'AUDIO', file: 'FILE', voice: 'VOICE' };

/** POST multipart: a client adds a screenshot, recording or file to a concern of theirs that BD has not yet picked up. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid concern id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (user.role !== 'CLIENT' && user.role !== 'ADMIN') return res.status(403).json({ error: 'Not allowed' });

  const concern = await prisma.clientConcern.findUnique({ where: { id } });
  if (!concern || concern.clientUserId !== user.id) return res.status(404).json({ error: 'Concern not found' });

  const dir = path.join(UPLOADS_DIR, concern.projectId, 'concerns', concern.id);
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
    return res.status(400).json({ error: 'Upload failed. The file may be too large.' });
  }

  const kindField = Object.keys(KIND_BY_FIELD).find((key) => files[key]);
  const uploaded = kindField ? files[kindField]?.[0] : undefined;
  if (!kindField || !uploaded) return res.status(400).json({ error: 'No file found' });

  const captionValue = Array.isArray(fields.caption) ? fields.caption[0] : fields.caption;
  const attachment = await prisma.clientConcernAttachment.create({
    data: {
      concernId: concern.id,
      kind: KIND_BY_FIELD[kindField],
      storagePath: `${concern.projectId}/concerns/${concern.id}/${path.basename(uploaded.filepath)}`,
      filename: uploaded.originalFilename || path.basename(uploaded.filepath),
      mimeType: uploaded.mimetype || 'application/octet-stream',
      sizeBytes: uploaded.size,
      caption: captionValue?.trim() || null,
    },
  });
  return res.status(201).json({ attachment: serializeConcernAttachment(attachment) });
}
