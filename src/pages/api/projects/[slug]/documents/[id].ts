import type { NextApiRequest, NextApiResponse } from 'next';
import { unlink } from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { UPLOADS_DIR } from '@/lib/chat';

/** DELETE a library document. Only the person who filed it, a project manager or an admin can remove it. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'DELETE') {
    res.setHeader('Allow', 'DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { slug, id } = req.query;
  if (typeof slug !== 'string' || typeof id !== 'string') return res.status(400).json({ error: 'Invalid request' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });

  const doc = await prisma.projectDocument.findFirst({ where: { id, project: { slug } } });
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  if (doc.uploadedById !== user.id && user.role !== 'ADMIN' && user.role !== 'PROJECT_MANAGER') {
    return res.status(403).json({ error: 'Only the person who filed this, or a project manager, can remove it' });
  }

  await prisma.projectDocument.delete({ where: { id: doc.id } });
  const resolved = path.join(UPLOADS_DIR, doc.storagePath);
  if (resolved.startsWith(UPLOADS_DIR)) await unlink(resolved).catch(() => undefined);
  return res.status(200).json({ ok: true });
}
