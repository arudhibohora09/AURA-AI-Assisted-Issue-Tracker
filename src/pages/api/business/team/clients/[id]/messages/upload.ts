import type { NextApiRequest, NextApiResponse } from 'next';
import { parseAndMirror } from '@/lib/storage';
import { randomUUID } from 'crypto';
import { mkdir } from 'fs/promises';
import path from 'path';
import formidable from 'formidable';
import type { AttachmentKind } from '@prisma/client';
import { getCurrentUser } from '@/lib/auth';
import { isBusinessTeam } from '@/lib/leadTypes';
import { clientForDeskById } from '@/lib/clientDesk';
import { createClientMessage } from '@/lib/clientChat';
import { UPLOADS_DIR } from '@/lib/chat';
import { MAX_CHAT_UPLOAD_BYTES, UPLOAD_FIELD_KINDS } from '@/lib/chatFiles';

export const config = { api: { bodyParser: false } };

const KIND_BY_FIELD: Record<string, AttachmentKind> = UPLOAD_FIELD_KINDS;

/** POST multipart: business development sends a client an image, file or voice note. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid request' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isBusinessTeam(user.role)) return res.status(403).json({ error: 'Only the business development team talks to clients' });

  const profile = await clientForDeskById(user, id);
  if (!profile) return res.status(404).json({ error: 'Client not found' });

  const dir = path.join(UPLOADS_DIR, profile.projectId, 'clients', profile.userId);
  await mkdir(dir, { recursive: true });

  const form = formidable({
    uploadDir: dir,
    maxFileSize: MAX_CHAT_UPLOAD_BYTES,
    filename: (_name, ext, part) => `${randomUUID()}${ext || path.extname(part.originalFilename || '')}`,
  });

  let fields: formidable.Fields;
  let files: formidable.Files;
  try {
    [fields, files] = await parseAndMirror(form, req);
  } catch {
    return res.status(400).json({ error: 'Upload failed. The file may be too large (100MB max).' });
  }

  const kindField = Object.keys(KIND_BY_FIELD).find((key) => files[key]);
  const uploaded = kindField ? files[kindField]?.[0] : undefined;
  if (!kindField || !uploaded) return res.status(400).json({ error: 'No image, file, or voice field found' });

  const bodyValue = Array.isArray(fields.body) ? fields.body[0] : fields.body;
  const message = await createClientMessage({
    projectId: profile.projectId,
    projectSlug: profile.project.slug,
    projectName: profile.project.name,
    clientUserId: profile.userId,
    senderId: user.id,
    senderName: user.name,
    fromClient: false,
    body: (bodyValue ?? '').trim(),
    attachment: {
      kind: KIND_BY_FIELD[kindField],
      storagePath: `${profile.projectId}/clients/${profile.userId}/${path.basename(uploaded.filepath)}`,
      filename: uploaded.originalFilename || path.basename(uploaded.filepath),
      mimeType: uploaded.mimetype || 'application/octet-stream',
      sizeBytes: uploaded.size,
    },
  });
  return res.status(201).json({ message });
}
