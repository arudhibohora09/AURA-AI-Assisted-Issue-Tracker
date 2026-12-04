import type { CSSProperties } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { COLORS } from '@/lib/theme';
import type { BdChatMessage } from '@/lib/bdChannel';
import type { UploadKind } from '@/lib/chatFiles';
import ChatComposer from '@/components/ChatComposer';
import MessageBody from '@/components/chat/MessageBody';
import AttachmentView from '@/components/chat/AttachmentView';

type Props = {
  /** Project whose developer thread to show. */
  slug: string;
  /** False while the panel is hidden (another tab, closed bubble): new messages from others are then reported as unread. */
  visible: boolean;
  onUnread?: (count: number) => void;
  /** Fixed height of the whole panel; omit to fill the parent. */
  height?: number | string;
  placeholder?: string;
};

/** Fast while the chat is open; while it is closed only an occasional check, just to light the unread badge. */
const POLL_OPEN_MS = 8000;
const POLL_CLOSED_MS = 60000;

/** The developer / business development thread of one project: text, links, @mentions, photos, videos, voice notes and files. Clients are not in it. */
export default function BdChatPanel({ slug, visible, onUnread, height, placeholder = 'Message… @ to mention' }: Props) {
  const [messages, setMessages] = useState<BdChatMessage[]>([]);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seen = useRef<Set<string>>(new Set());
  const first = useRef(true);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const onUnreadRef = useRef(onUnread);
  onUnreadRef.current = onUnread;
  const listRef = useRef<HTMLDivElement>(null);

  const add = useCallback((incoming: BdChatMessage[]) => {
    const fresh = incoming.filter((m) => !seen.current.has(m.id));
    fresh.forEach((m) => seen.current.add(m.id));
    if (fresh.length > 0) setMessages((prev) => [...prev, ...fresh]);
    return fresh;
  }, []);

  const load = useCallback(async () => {
    if (!slug) return;
    try {
      const res = await fetch(`/api/projects/${slug}/bd-chat`);
      if (!res.ok) return;
      const data = await res.json();
      setPeople(data.people ?? []);
      const fresh = add(data.messages as BdChatMessage[]);
      const fromOthers = fresh.filter((m) => !m.mine).length;
      if (!first.current && !visibleRef.current && fromOthers > 0) onUnreadRef.current?.(fromOthers);
      first.current = false;
    } catch {
      // try again on the next poll
    }
  }, [slug, add]);

  useEffect(() => {
    seen.current = new Set();
    first.current = true;
    setMessages([]);
    setError(null);
    load();
  }, [slug, load]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, visible ? POLL_OPEN_MS : POLL_CLOSED_MS);
    // Catch up straight away when the chat is opened or the tab comes back.
    const onVisible = () => {
      if (!document.hidden && visibleRef.current) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    if (visible) load();
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load, visible]);

  useEffect(() => {
    if (visible) listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, visible]);

  async function sendText(body: string) {
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${slug}/bd-chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || 'Could not send');
      add([data.message]);
    } catch {
      setError('Network error');
    } finally {
      setSending(false);
    }
  }

  async function sendAttachment(kind: UploadKind, file: File | Blob, filename: string, caption?: string) {
    setSending(true);
    setError(null);
    try {
      const form = new FormData();
      form.append(kind, file, filename);
      if (caption?.trim()) form.append('body', caption.trim());
      const res = await fetch(`/api/projects/${slug}/bd-chat/upload`, { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || 'Could not send the file');
      add([data.message]);
    } catch {
      setError('Network error');
    } finally {
      setSending(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: height ?? '100%', minHeight: 0 }}>
      <div ref={listRef} style={listStyle}>
        {messages.length === 0 && <p style={{ color: '#999', fontSize: 13, textAlign: 'center', marginTop: 28 }}>No messages yet. Start the conversation.</p>}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const grouped = prev && prev.senderId === m.senderId && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
          return (
            <div key={m.id} style={{ display: 'flex', flexDirection: 'column', alignItems: m.mine ? 'flex-end' : 'flex-start', marginTop: grouped ? 3 : 12 }}>
              {!m.mine && !grouped && (
                <span style={{ fontSize: 11, color: '#6B6890', marginBottom: 3 }}>
                  {m.senderName}{' '}
                  <span style={{ ...tagStyle, background: m.side === 'BD' ? '#E0F2FE' : '#EDE9FE', color: m.side === 'BD' ? '#075985' : '#5B21B6' }}>{m.side === 'BD' ? 'BD' : 'Dev'}</span>
                </span>
              )}
              <div style={{ ...bubbleStyle, background: m.mine ? COLORS.primary : '#F3F2FA', color: m.mine ? '#fff' : COLORS.ink, borderBottomRightRadius: m.mine ? 4 : 14, borderBottomLeftRadius: m.mine ? 14 : 4 }}>
                {m.body && <MessageBody body={m.body} mentionables={people} onDark={m.mine} />}
                {m.attachments.map((a) => (
                  <div key={a.id} style={{ marginTop: m.body ? 6 : 0 }}>
                    <AttachmentView attachment={a} width={200} onDark={m.mine} />
                  </div>
                ))}
              </div>
              <span style={{ fontSize: 10, color: '#aaa', marginTop: 2 }}>{new Date(m.createdAt).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}</span>
            </div>
          );
        })}
      </div>
      {error && <p style={{ color: COLORS.danger, fontSize: 12, margin: '0 12px 4px' }}>{error}</p>}
      <ChatComposer members={people} sending={sending} compact placeholder={placeholder} accent="#0F766E" onSendText={sendText} onSendAttachment={sendAttachment} />
    </div>
  );
}

const listStyle: CSSProperties = { flex: 1, minHeight: 0, overflowY: 'auto', padding: '4px 14px 12px' };
const bubbleStyle: CSSProperties = { maxWidth: '88%', padding: '8px 12px', borderRadius: 14, fontSize: 13, wordBreak: 'break-word' };
const tagStyle: CSSProperties = { padding: '0 6px', borderRadius: 999, fontSize: 10, fontWeight: 700 };
