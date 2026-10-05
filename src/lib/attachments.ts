export type ClientAttachmentKind = 'image' | 'video' | 'audio' | 'file';

export function kindForFile(file: File): ClientAttachmentKind {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  return 'file';
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function iconForKind(kind: string): string {
  switch (kind.toLowerCase()) {
    case 'image':
      return '🖼️';
    case 'video':
      return '🎞️';
    case 'audio':
      return '🎧';
    case 'voice':
      return '🎙️';
    default:
      return '📎';
  }
}
