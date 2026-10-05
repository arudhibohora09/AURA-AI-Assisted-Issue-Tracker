import type { NextApiRequest, NextApiResponse } from 'next';
import { randomUUID } from 'crypto';
import { mkdir } from 'fs/promises';
import path from 'path';
import formidable from 'formidable';
import type { AttachmentKind } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { canReplyToClient, createClientMessage } from '@/lib/clientChat';
import { MAX_UPLOAD_BYTES, UPLOADS_DIR } from '@/lib/chat';

export const config = {
  api: { bodyParser: false },
};

const KIND_BY_FIELD: Record<string, AttachmentKind> = {
  image: 'IMAGE',
  file: 'FILE',
  voice: 'VOICE',
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { slug, clientUserId } = req.query;
  if (typeof slug !== 'string' || typeof clientUserId !== 'string') {
    return res.status(400).json({ error: 'Invalid request' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (!isStaff(user.role)) {
    return res.status(403).json({ error: 'Not available for business accounts' });
  }

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }

  const profile = await prisma.clientProfile.findFirst({ where: { userId: clientUserId, projectId: project.id } });
  if (!profile) {
    return res.status(404).json({ error: 'Client not found on this project' });
  }

  const canReply = await canReplyToClient(user.id, user.role, project.id);
  if (!canReply) {
    return res.status(403).json({ error: 'Only the project lead can reply to client messages' });
  }

  const dir = path.join(UPLOADS_DIR, project.id, 'clients', clientUserId);
  await mkdir(dir, { recursive: true });

  const form = formidable({
    uploadDir: dir,
    maxFileSize: MAX_UPLOAD_BYTES,
    filename: (_name, ext, part) => `${randomUUID()}${ext || path.extname(part.originalFilename || '')}`,
  });

  let fields: formidable.Fields;
  let files: formidable.Files;
  try {
    [fields, files] = await form.parse(req);
  } catch {
    return res.status(400).json({ error: 'Upload failed — file may be too large (15MB max)' });
  }

  const kindField = Object.keys(KIND_BY_FIELD).find((key) => files[key]);
  const uploaded = kindField ? files[kindField]?.[0] : undefined;
  if (!kindField || !uploaded) {
    return res.status(400).json({ error: 'No image, file, or voice field found' });
  }

  const bodyValue = Array.isArray(fields.body) ? fields.body[0] : fields.body;

  const message = await createClientMessage({
    projectId: project.id,
    projectSlug: project.slug,
    projectName: project.name,
    clientUserId,
    senderId: user.id,
    senderName: user.name,
    fromClient: false,
    body: (bodyValue ?? '').trim(),
    attachment: {
      kind: KIND_BY_FIELD[kindField],
      storagePath: `${project.id}/clients/${clientUserId}/${path.basename(uploaded.filepath)}`,
      filename: uploaded.originalFilename || path.basename(uploaded.filepath),
      mimeType: uploaded.mimetype || 'application/octet-stream',
      sizeBytes: uploaded.size,
    },
  });

  return res.status(201).json({ message });
}
