import type { NextApiRequest, NextApiResponse } from 'next';
import { parseAndMirror } from '@/lib/storage';
import { randomUUID } from 'crypto';
import { mkdir } from 'fs/promises';
import path from 'path';
import formidable from 'formidable';
import type { AttachmentKind } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { assertProjectAccess, createProjectMessage, UPLOADS_DIR, ProjectAccessError } from '@/lib/chat';
import { MAX_CHAT_UPLOAD_BYTES, UPLOAD_FIELD_KINDS } from '@/lib/chatFiles';

export const config = {
  api: { bodyParser: false },
};

const KIND_BY_FIELD: Record<string, AttachmentKind> = UPLOAD_FIELD_KINDS;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { slug } = req.query;
  if (typeof slug !== 'string') {
    return res.status(400).json({ error: 'Invalid project slug' });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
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

  try {
    await assertProjectAccess(project.id, user.id);
  } catch (err) {
    if (err instanceof ProjectAccessError) {
      return res.status(403).json({ error: 'You are not a member of this project' });
    }
    throw err;
  }

  const projectDir = path.join(UPLOADS_DIR, project.id);
  await mkdir(projectDir, { recursive: true });

  const form = formidable({
    uploadDir: projectDir,
    maxFileSize: MAX_CHAT_UPLOAD_BYTES,
    filename: (_name, ext, part) => `${randomUUID()}${ext || path.extname(part.originalFilename || '')}`,
  });

  let fields: formidable.Fields;
  let files: formidable.Files;
  try {
    [fields, files] = await parseAndMirror(form, req);
  } catch {
    return res.status(400).json({ error: 'Upload failed — file may be too large (100MB max)' });
  }

  const kindField = Object.keys(KIND_BY_FIELD).find((key) => files[key]);
  const uploaded = kindField ? files[kindField]?.[0] : undefined;
  if (!kindField || !uploaded) {
    return res.status(400).json({ error: 'No image, file, or voice field found' });
  }

  const bodyValue = Array.isArray(fields.body) ? fields.body[0] : fields.body;

  const message = await createProjectMessage({
    projectId: project.id,
    projectSlug: project.slug,
    projectName: project.name,
    authorId: user.id,
    authorName: user.name,
    body: (bodyValue ?? '').trim(),
    attachment: {
      kind: KIND_BY_FIELD[kindField],
      storagePath: `${project.id}/${path.basename(uploaded.filepath)}`,
      filename: uploaded.originalFilename || path.basename(uploaded.filepath),
      mimeType: uploaded.mimetype || 'application/octet-stream',
      sizeBytes: uploaded.size,
    },
  });

  return res.status(201).json({ message });
}
