import type { NextApiRequest, NextApiResponse } from 'next';
import { createReadStream } from 'fs';
import { stat } from 'fs/promises';
import path from 'path';
import { getCurrentUser } from '@/lib/auth';
import { ensureLocal } from '@/lib/storage';
import { AVATARS_DIR, AVATAR_FILE_PATTERN, AVATAR_MIME_BY_EXT, avatarFileFromUrl } from '@/lib/avatars';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });

  let file = typeof req.query.file === 'string' ? req.query.file : '';
  const isMe = file === 'me';
  if (isMe) {
    // The signed-in user's own photo; their stored URL decides the file.
    file = avatarFileFromUrl(user.avatarUrl) ?? '';
    if (!file) {
      // No photo yet: serve the initial as an image so the header avatar never 404s.
      const initial = (user.name.trim()[0] ?? '?').toUpperCase().replace(/[<>&"']/g, '?');
      res.setHeader('Content-Type', 'image/svg+xml');
      res.setHeader('Cache-Control', 'private, no-cache');
      return res.status(200).send(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#5B3FD9"/><text x="32" y="43" font-family="system-ui,sans-serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">${initial}</text></svg>`
      );
    }
  }
  if (!AVATAR_FILE_PATTERN.test(file)) return res.status(400).json({ error: 'Invalid file' });

  const resolved = path.join(AVATARS_DIR, file);
  let fileStat;
  try {
    if (!(await ensureLocal(resolved))) return res.status(404).json({ error: 'Not found' });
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
