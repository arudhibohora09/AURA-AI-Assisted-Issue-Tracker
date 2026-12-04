import type { CSSProperties } from 'react';
import { canPreviewInline, fileIcon, formatBytes } from '@/lib/chatFiles';
import { COLORS } from '@/lib/theme';

export type ChatAttachment = { id: string; kind: string; url: string; filename: string; mimeType: string; sizeBytes: number };

type Props = {
  attachment: ChatAttachment;
  /** Thumbnail / player width. */
  width?: number;
  onDark?: boolean;
};

/** One shared file inside a chat: photos and videos play in place, voice notes have a player, documents get a card. */
export default function AttachmentView({ attachment: a, width = 220, onDark }: Props) {
  const isVideo = a.kind === 'VIDEO' || (a.kind === 'FILE' && a.mimeType.startsWith('video/'));
  const isAudio = a.kind === 'VOICE' || a.kind === 'AUDIO' || (a.kind === 'FILE' && a.mimeType.startsWith('audio/'));
  const isImage = a.kind === 'IMAGE';

  if (isImage) {
    return (
      <a href={a.url} target="_blank" rel="noreferrer" title={a.filename}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={a.url} alt={a.filename} style={{ maxWidth: '100%', width, height: 'auto', borderRadius: 10, display: 'block' }} />
      </a>
    );
  }
  if (isVideo) {
    return (
      <div>
        <video controls preload="metadata" src={a.url} style={{ maxWidth: '100%', width: Math.max(width, 240), borderRadius: 10, display: 'block', background: '#000' }} />
        <a href={a.url} download={a.filename} style={{ ...linkStyle, color: onDark ? '#fff' : COLORS.primaryDark }}>
          {a.filename} · {formatBytes(a.sizeBytes)}
        </a>
      </div>
    );
  }
  if (isAudio) {
    return (
      <div>
        <audio controls preload="metadata" src={a.url} style={{ height: 34, maxWidth: '100%' }} />
        {a.kind !== 'VOICE' && (
          <a href={a.url} download={a.filename} style={{ ...linkStyle, color: onDark ? '#fff' : COLORS.primaryDark }}>
            {a.filename}
          </a>
        )}
      </div>
    );
  }
  return (
    <div style={{ ...cardStyle, background: onDark ? 'rgba(255,255,255,0.14)' : '#fafafa', borderColor: onDark ? 'rgba(255,255,255,0.3)' : COLORS.border, color: onDark ? '#fff' : COLORS.ink }}>
      <span style={{ fontSize: 22 }} aria-hidden="true">
        {fileIcon(a.filename, a.mimeType)}
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontWeight: 600, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.filename}</div>
        <div style={{ fontSize: 11, opacity: 0.75 }}>{formatBytes(a.sizeBytes)}</div>
      </div>
      {canPreviewInline(a.mimeType) && (
        <a href={`${a.url}?inline=1`} target="_blank" rel="noreferrer" style={{ ...actionStyle, color: onDark ? '#fff' : COLORS.primaryDark }}>
          Open
        </a>
      )}
      <a href={a.url} download={a.filename} style={{ ...actionStyle, color: onDark ? '#fff' : COLORS.primaryDark }}>
        Download
      </a>
    </div>
  );
}

const cardStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 10, border: '1px solid', maxWidth: 280 };
const actionStyle: CSSProperties = { fontSize: 12, fontWeight: 700, textDecoration: 'none' };
const linkStyle: CSSProperties = { display: 'inline-block', marginTop: 4, fontSize: 11, textDecoration: 'underline' };
