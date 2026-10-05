import type { NextApiRequest, NextApiResponse } from 'next';
import { createReadStream } from 'fs';
import { stat } from 'fs/promises';
import path from 'path';
import { getCurrentUser } from '@/lib/auth';
import { AVATARS_DIR, AVATAR_FILE_PATTERN, AVATAR_MIME_BY_EXT, avatarFileFromUrl } from '@/lib/avatars';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });

  let file = typeof req.query.file === 'string' ? req.query.file : '';
  const isMe = file === 'me';
  if (isMe) {
    // The signed-in user's own photo; their stored URL decides the file.
    file = avatarFileFromUrl(user.avatarUrl) ?? '';
    if (!file) return res.status(404).json({ error: 'No photo' });
  }
  if (!AVATAR_FILE_PATTERN.test(file)) return res.status(400).json({ error: 'Invalid file' });

  const resolved = path.join(AVATARS_DIR, file);
  let fileStat;
  try {
    fileStat = await stat(resolved);
  } catch {
    return res.status(404).json({ error: 'Not found' });
  }

  res.setHeader('Content-Type', AVATAR_MIME_BY_EXT[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
  res.setHeader('Content-Length', fileStat.size);
  // File names are unique per upload, so a stored URL can be cached hard; "me" can change under the same URL.
  res.setHeader('Cache-Control', isMe ? 'private, no-cache' : 'private, max-age=31536000, immutable');
  createReadStream(resolved).pipe(res);
}
