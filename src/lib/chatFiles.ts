// Pure helpers shared by every chat box: file kinds and links. Safe to import from pages and API code alike.

export type UploadKind = 'image' | 'video' | 'audio' | 'file' | 'voice';

/** The upload field name for a picked file, decided by its type. */
export function uploadKindForFile(file: { type: string }): Exclude<UploadKind, 'voice'> {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  return 'file';
}

/** Multipart field names accepted by every chat upload route, and the stored kind each one means. */
export const UPLOAD_FIELD_KINDS = { image: 'IMAGE', video: 'VIDEO', audio: 'AUDIO', file: 'FILE', voice: 'VOICE' } as const;

/** One cap for every chat: videos are the reason it is generous. */
export const MAX_CHAT_UPLOAD_BYTES = 100 * 1024 * 1024;

export function fileIcon(filename: string, mimeType: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  if (mimeType === 'application/pdf' || ext === 'pdf') return '📕';
  if (['xls', 'xlsx', 'csv'].includes(ext)) return '📗';
  if (['doc', 'docx', 'rtf'].includes(ext)) return '📘';
  if (['ppt', 'pptx'].includes(ext)) return '📙';
  if (['zip', 'rar', '7z', 'gz', 'tar'].includes(ext)) return '🗜️';
  if (['txt', 'md', 'log', 'json', 'xml'].includes(ext)) return '📄';
  return '📎';
}

/** Types a browser can show without downloading. Never HTML or SVG: a shared file must not be able to run script. */
export const INLINE_SAFE_TYPES = new Set(['application/pdf', 'text/plain', 'text/csv', 'application/json']);
export function canPreviewInline(mimeType: string): boolean {
  return INLINE_SAFE_TYPES.has(mimeType);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"')\]]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

export type TextPart = { text: string; href?: string };

/** Splits text into plain parts and http(s) links. Only http and https are ever linked. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    let url = match[0];
    const trimmed = url.replace(TRAILING_PUNCTUATION, '');
    const tail = url.slice(trimmed.length);
    url = trimmed;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: url, href: url });
    if (tail) parts.push({ text: tail });
    last = start + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** Every distinct link in a message body. */
export function linksIn(text: string): string[] {
  return [...new Set(splitLinks(text).filter((p) => p.href).map((p) => p.href as string))];
}

/** "docs.google.com" from a URL, for the small preview card. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Where a shared file came from. Documents are files filed straight into the project's library. */
export type FileSource = 'Documents' | 'Project chat' | 'Tasks' | 'Developer chat' | 'Client conversation' | 'Client concerns' | 'Direct';

/** One row of the Files page: a shared attachment plus who sent it and where. */
export type SharedFile = {
  id: string;
  kind: string;
  url: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  by: string;
  /** Short label of the place it was shared, e.g. "Developer chat". */
  where: string;
  source?: FileSource;
  /** Only for library documents. */
  category?: string;
  description?: string | null;
  canDelete?: boolean;
};

export type FileGroup = 'media' | 'voice' | 'documents';

export function fileGroup(f: Pick<SharedFile, 'kind' | 'mimeType'>): FileGroup {
  if (f.kind === 'IMAGE' || f.kind === 'VIDEO' || f.mimeType.startsWith('image/') || f.mimeType.startsWith('video/')) return 'media';
  if (f.kind === 'VOICE' || f.kind === 'AUDIO' || f.mimeType.startsWith('audio/')) return 'voice';
  return 'documents';
}
