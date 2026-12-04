import type { NextApiRequest, NextApiResponse } from 'next';
import { parseAndMirror, removeFile } from '@/lib/storage';
import { randomUUID } from 'crypto';
import { mkdir, unlink } from 'fs/promises';
import path from 'path';
import formidable from 'formidable';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { UPLOADS_DIR } from '@/lib/chat';
import { MAX_CHAT_UPLOAD_BYTES } from '@/lib/chatFiles';
import { projectFileAccess } from '@/lib/projectFiles';

export const config = { api: { bodyParser: false } };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() ?? '';

/** POST multipart: file one or more documents into a project's library (field `file`, optional `category` and `description`). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { slug } = req.query;
  if (typeof slug !== 'string') return res.status(400).json({ error: 'Invalid project' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  const project = await prisma.project.findUnique({ where: { slug }, select: { id: true } });
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (!(await projectFileAccess(user, project.id)).library) return res.status(403).json({ error: 'You are not a member of this project' });

  const dir = path.join(UPLOADS_DIR, project.id, 'docs');
  await mkdir(dir, { recursive: true });
  const form = formidable({
    uploadDir: dir,
    multiples: true,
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

  const uploaded = files.file ?? [];
  if (uploaded.length === 0) return res.status(400).json({ error: 'Choose a file to upload' });

  const category = first(fields.category).slice(0, 40) || 'General';
  const description = first(fields.description).slice(0, 500) || null;

  try {
    const created = await prisma.$transaction(
      uploaded.map((f) =>
        prisma.projectDocument.create({
          data: {
            projectId: project.id,
            uploadedById: user.id,
            category,
            description,
            storagePath: `${project.id}/docs/${path.basename(f.filepath)}`,
            filename: f.originalFilename || path.basename(f.filepath),
            mimeType: f.mimetype || 'application/octet-stream',
            sizeBytes: f.size,
          },
        })
      )
    );
    return res.status(201).json({ count: created.length });
  } catch (err) {
    await Promise.all(uploaded.map((f) => removeFile(f.filepath)));
    throw err;
  }
}
