import path from 'path';
import { UPLOADS_DIR } from '@/lib/chat';

export const AVATARS_DIR = path.join(UPLOADS_DIR, 'avatars');
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const AVATAR_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export const AVATAR_FILE_PATTERN = /^[\w-]+\.(png|jpe?g|webp|gif)$/i;

export function avatarUrlFor(filename: string): string {
  return `/api/avatars/${filename}`;
}

/** The stored file name behind an `/api/avatars/<file>` URL, or null for anything else. */
export function avatarFileFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const file = url.split('?')[0].split('/').pop() ?? '';
  return AVATAR_FILE_PATTERN.test(file) ? file : null;
}
