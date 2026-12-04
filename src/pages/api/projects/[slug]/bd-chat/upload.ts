import type { NextApiRequest, NextApiResponse } from 'next';
import { parseAndMirror } from '@/lib/storage';
import { randomUUID } from 'crypto';
import { mkdir } from 'fs/promises';
import path from 'path';
import formidable from 'formidable';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { UPLOADS_DIR } from '@/lib/chat';
import { MAX_CHAT_UPLOAD_BYTES, UPLOAD_FIELD_KINDS } from '@/lib/chatFiles';
import { extractMentionedUserIds } from '@/lib/mentions';
import { BD_MESSAGE_INCLUDE, bdChannelPeople, canUseBdChannel, notifyBdMessage, serializeBdMessage } from '@/lib/bdChannel';

export const config = { api: { bodyParser: false } };

/** POST multipart: a photo, video, voice note or any file (with an optional caption) in the developer / business development thread. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { slug } = req.query;
  if (typeof slug !== 'string') return res.status(400).json({ error: 'Invalid project slug' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (!(await canUseBdChannel(user, project.id))) return res.status(403).json({ error: 'You are not part of this project' });

  const dir = path.join(UPLOADS_DIR, project.id, 'bd');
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
  const mentioned = caption ? extractMentionedUserIds(caption, (await bdChannelPeople(project.id)).filter((p) => p.id !== user.id)) : [];
  const message = await prisma.bdMessage.create({
    data: {
      projectId: project.id,
      senderId: user.id,
      body: caption,
      mentionedUserIds: mentioned,
      attachments: {
        create: [
          {
            kind: UPLOAD_FIELD_KINDS[kindField],
            storagePath: `${project.id}/bd/${path.basename(uploaded.filepath)}`,
            filename: uploaded.originalFilename || path.basename(uploaded.filepath),
            mimeType: uploaded.mimetype || 'application/octet-stream',
            sizeBytes: uploaded.size,
          },
        ],
      },
    },
    include: BD_MESSAGE_INCLUDE,
  });
  await notifyBdMessage({ project, sender: user, mentioned, text: caption ? caption.slice(0, 80) : `sent a ${kindField === 'voice' ? 'voice note' : kindField}` });
  return res.status(201).json({ message: serializeBdMessage(user.id, message) });
}
