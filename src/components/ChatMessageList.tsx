import type { CSSProperties } from 'react';
import { DateTime } from '@/hooks/useCalendarMode';
import { useEffect, useRef } from 'react';
import MessageBody from '@/components/chat/MessageBody';
import AttachmentView from '@/components/chat/AttachmentView';
import { COLORS } from '@/lib/theme';
import type { ChatMember, ChatMessage } from '@/hooks/useProjectChat';

type Props = {
  messages: ChatMessage[];
  members: ChatMember[];
  compact?: boolean;
};

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ChatMessageList({ messages, members, compact }: Props) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  return (
    <div ref={listRef} style={{ ...listStyle, padding: compact ? 10 : 16 }}>
      {messages.map((m) => (
        <div key={m.id} style={{ marginBottom: compact ? 10 : 12 }}>
          <div style={{ fontSize: 12, color: '#888' }}>
            <strong style={{ color: COLORS.ink }}>{m.authorName}</strong>
            {'  '}
            <DateTime value={m.createdAt} />
          </div>
          {m.body && <MessageBody body={m.body} mentionables={members} fontSize={compact ? 13 : 14} />}
          {m.attachments.map((a) => (
            <div key={a.id} style={{ marginTop: 6 }}>
              <AttachmentView attachment={a} width={compact ? 180 : 240} />
            </div>
          ))}
        </div>
      ))}
      {messages.length === 0 && <p style={{ color: '#aaa', fontSize: 13 }}>No messages yet — say hello.</p>}
    </div>
  );
}

const listStyle: CSSProperties = {
  flex: 1,
  overflowY: 'auto',
};

const mentionStyle: CSSProperties = {
  background: '#FEF3C7',
  color: COLORS.primaryDark,
  borderRadius: 4,
  padding: '0 3px',
  fontWeight: 600,
};

const fileCardStyle: CSSProperties = {
  display: 'inline-block',
  padding: '6px 10px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  background: '#fafafa',
  fontSize: 12,
  color: COLORS.ink,
  textDecoration: 'none',
};
