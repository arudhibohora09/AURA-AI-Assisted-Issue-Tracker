import type { NextApiRequest, NextApiResponse } from 'next';
import { parseAndMirror, removeFile } from '@/lib/storage';
import { randomUUID } from 'crypto';
import { mkdir, unlink } from 'fs/promises';
import path from 'path';
import formidable from 'formidable';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { AVATARS_DIR, AVATAR_MIME_BY_EXT, MAX_AVATAR_BYTES, avatarFileFromUrl, avatarUrlFor } from '@/lib/avatars';

export const config = {
  api: { bodyParser: false },
};

const first = (v: string[] | string | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * POST   multipart: `photo` file + `target` ("user" | "company") + optional `id`
 * DELETE ?target=user|company&id=…
 * Users may change their own photo; admins may change anyone's. Company logos: admins, or the business account itself.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const me = await getCurrentUser(req);
  if (!me) return res.status(401).json({ error: 'Not signed in' });

  await mkdir(AVATARS_DIR, { recursive: true });

  let target: string | undefined;
  let id: string | undefined;
  let newFile: string | null = null;

  if (req.method === 'POST') {
    const form = formidable({
      uploadDir: AVATARS_DIR,
      maxFileSize: MAX_AVATAR_BYTES,
      filter: ({ mimetype }) => Boolean(mimetype && Object.values(AVATAR_MIME_BY_EXT).includes(mimetype)),
      filename: (_name, ext, part) => `${randomUUID()}${(ext || path.extname(part.originalFilename || '')).toLowerCase()}`,
    });
    let fields: formidable.Fields;
    let files: formidable.Files;
    try {
      [fields, files] = await parseAndMirror(form, req);
    } catch {
      return res.status(400).json({ error: 'Upload failed. Use a PNG, JPG, WEBP or GIF image under 5MB.' });
    }
    target = first(fields.target);
    id = first(fields.id);
    const uploaded = files.photo?.[0];
    if (!uploaded) return res.status(400).json({ error: 'No image found. Use a PNG, JPG, WEBP or GIF under 5MB.' });
    newFile = path.basename(uploaded.filepath);
  } else {
    target = typeof req.query.target === 'string' ? req.query.target : undefined;
    id = typeof req.query.id === 'string' ? req.query.id : undefined;
  }

  const discard = async () => {
    if (newFile) await removeFile(path.join(AVATARS_DIR, newFile));
  };
  const removeOld = async (url: string | null) => {
    const old = avatarFileFromUrl(url);
    if (old && old !== newFile) await removeFile(path.join(AVATARS_DIR, old));
  };
  const nextUrl = newFile ? avatarUrlFor(newFile) : null;

  if (target === 'user') {
    const userId = id || me.id;
    if (userId !== me.id && me.role !== 'ADMIN') {
      await discard();
      return res.status(403).json({ error: 'You can only change your own photo' });
    }
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      await discard();
      return res.status(404).json({ error: 'User not found' });
    }
    await prisma.user.update({ where: { id: userId }, data: { avatarUrl: nextUrl } });
    await removeOld(user.avatarUrl);
    return res.status(200).json({ url: nextUrl });
  }

  if (target === 'company') {
    // Admins may change any company's logo; a business account may change its own.
    const own = me.role === 'CLIENT' ? await prisma.clientProfile.findUnique({ where: { userId: me.id } }) : null;
    const companyId = id || own?.id;
    if (me.role !== 'ADMIN' && (!own || companyId !== own.id)) {
      await discard();
      return res.status(403).json({ error: 'You can only change your own company logo' });
    }
    if (!companyId) {
      await discard();
      return res.status(400).json({ error: 'Missing company id' });
    }
    const profile = await prisma.clientProfile.findUnique({ where: { id: companyId } });
    if (!profile) {
      await discard();
      return res.status(404).json({ error: 'Company not found' });
    }
    await prisma.clientProfile.update({ where: { id: companyId }, data: { logoUrl: nextUrl } });
    await removeOld(profile.logoUrl);
    return res.status(200).json({ url: nextUrl });
  }

  await discard();
  return res.status(400).json({ error: 'Invalid target' });
}
