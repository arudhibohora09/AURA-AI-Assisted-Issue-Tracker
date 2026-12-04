import type { NextApiRequest, NextApiResponse } from 'next';
import { parseAndMirror } from '@/lib/storage';
import { randomUUID } from 'crypto';
import { mkdir } from 'fs/promises';
import path from 'path';
import formidable from 'formidable';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { notifyUsers } from '@/lib/notify';
import { UPLOADS_DIR } from '@/lib/chat';
import { MAX_CHAT_UPLOAD_BYTES, UPLOAD_FIELD_KINDS } from '@/lib/chatFiles';
import { canDirectMessage, DIRECT_MESSAGE_INCLUDE, otherId, previewOf, serializeDirectMessage, threadFor, touchThread } from '@/lib/direct';

export const config = { api: { bodyParser: false } };

/** POST multipart: a photo, video, voice note or any file (with an optional caption) in a direct conversation. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid conversation' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canDirectMessage(user)) return res.status(403).json({ error: 'Only the business development team can use messages' });
  const thread = await threadFor(user.id, id);
  if (!thread) return res.status(404).json({ error: 'Conversation not found' });

  const dir = path.join(UPLOADS_DIR, 'direct', thread.id);
  await mkdir(dir, { recursive: true });
  const form = formidable({ uploadDir: dir, maxFileSize: MAX_CHAT_UPLOAD_BYTES, filename: (_n, ext, part) => `${randomUUID()}${ext || path.extname(part.originalFilename || '')}` });

  let fields: formidable.Fields;
  let files: formidable.Files;
  try {
    [fields, files] = await parseAndMirror(form, req);
  } catch {
    return res.status(400).json({ error: 'Upload failed. The file may be too large (100MB max).' });
  }

  const kindField = (Object.keys(UPLOAD_FIELD_KINDS) as (keyof typeof UPLOAD_FIELD_KINDS)[]).find((key) => files[key]);
  const uploaded = kindField ? files[kindField]?.[0] : undefined;
  if (!kindField || !uploaded) return res.status(400).json({ error: 'No file found' });

  const caption = ((Array.isArray(fields.body) ? fields.body[0] : fields.body) ?? '').trim();
  const kind = UPLOAD_FIELD_KINDS[kindField];
  const message = await prisma.directMessage.create({
    data: {
      threadId: thread.id,
      senderId: user.id,
      body: caption,
      attachments: {
        create: [{ kind, storagePath: `direct/${thread.id}/${path.basename(uploaded.filepath)}`, filename: uploaded.originalFilename || path.basename(uploaded.filepath), mimeType: uploaded.mimetype || 'application/octet-stream', sizeBytes: uploaded.size }],
      },
    },
    include: DIRECT_MESSAGE_INCLUDE,
  });
  await touchThread(thread, user.id, message.createdAt);
  await notifyUsers([otherId(thread, user.id)], user.id, 'MENTION', `${user.name}: ${previewOf(caption, [kind])}`, `/messages?thread=${thread.id}`);
  return res.status(201).json({ message: serializeDirectMessage(user.id, message) });
}
