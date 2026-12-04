import type { CSSProperties } from 'react';
import { DateTime } from '@/hooks/useCalendarMode';
import { useEffect, useRef } from 'react';
import MessageBody from '@/components/chat/MessageBody';
import AttachmentView from '@/components/chat/AttachmentView';
import { CLIENT_COLORS } from '@/lib/theme';
import type { ClientChatMessage } from '@/lib/clientChat';

type Props = {
  messages: ClientChatMessage[];
  mentionCandidates: { id: string; name: string }[];
  compact?: boolean;
};

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ClientChatMessageList({ messages, mentionCandidates, compact }: Props) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  return (
    <div ref={listRef} style={{ ...listStyle, padding: compact ? 10 : 16 }}>
      {messages.map((m) => (
        <div key={m.id} style={{ display: 'flex', justifyContent: m.fromClient ? 'flex-end' : 'flex-start', marginBottom: compact ? 10 : 12 }}>
          <div style={m.fromClient ? bubbleMineStyle : bubbleTheirsStyle}>
            {!m.fromClient && <div style={senderNameStyle}>{m.senderName}</div>}
            {m.body && <MessageBody body={m.body} mentionables={mentionCandidates} fontSize={compact ? 13 : 14} onDark={m.fromClient} />}
            {m.attachments.map((a) => (
              <div key={a.id} style={{ marginTop: 6 }}>
                <AttachmentView attachment={a} width={compact ? 180 : 240} onDark={m.fromClient} />
              </div>
            ))}
            <div style={timeStyle}><DateTime value={m.createdAt} /></div>
          </div>
        </div>
      ))}
      {messages.length === 0 && <p style={{ color: '#94b2c4', fontSize: 13 }}>No messages yet — say hello.</p>}
    </div>
  );
}

const listStyle: CSSProperties = {
  flex: 1,
  overflowY: 'auto',
  overflowX: 'hidden',
  minWidth: 0,
};

const bubbleMineStyle: CSSProperties = {
  maxWidth: '80%',
  minWidth: 0,
  overflowWrap: 'anywhere',
  background: CLIENT_COLORS.primary,
  color: '#fff',
  borderRadius: '12px 12px 2px 12px',
  padding: '8px 12px',
  fontSize: 13,
};

const bubbleTheirsStyle: CSSProperties = {
  maxWidth: '80%',
  minWidth: 0,
  overflowWrap: 'anywhere',
  background: CLIENT_COLORS.bg,
  color: CLIENT_COLORS.ink,
  borderRadius: '12px 12px 12px 2px',
  padding: '8px 12px',
  fontSize: 13,
  border: `1px solid ${CLIENT_COLORS.border}`,
};

const senderNameStyle: CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: CLIENT_COLORS.primaryDark,
  marginBottom: 2,
};

const timeStyle: CSSProperties = {
  fontSize: 10,
  opacity: 0.75,
  marginTop: 4,
};

const mentionStyle: CSSProperties = {
  background: '#FEF3C7',
  color: CLIENT_COLORS.primaryDark,
  borderRadius: 4,
  padding: '0 3px',
  fontWeight: 600,
};

function fileCardStyle(fromClient: boolean): CSSProperties {
  return {
    display: 'inline-block',
    padding: '6px 10px',
    borderRadius: 6,
    border: `1px solid ${fromClient ? 'rgba(255,255,255,0.4)' : CLIENT_COLORS.border}`,
    background: fromClient ? 'rgba(255,255,255,0.15)' : '#fafafa',
    fontSize: 12,
    color: 'inherit',
    textDecoration: 'none',
  };
}
