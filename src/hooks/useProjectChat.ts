import type { UploadKind } from '@/lib/chatFiles';
import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';

export type AttachmentKind = 'IMAGE' | 'FILE' | 'VOICE' | 'AUDIO' | 'VIDEO';
export type ChatAttachment = {
  id: string;
  kind: AttachmentKind;
  url: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
};
export type ChatMessage = {
  id: string;
  body: string;
  mentionedUserIds: string[];
  createdAt: string;
  authorId: string;
  authorName: string;
  attachments: ChatAttachment[];
};
export type ChatMember = { id: string; name: string };

const RECONCILE_MS = 30000;

export function useProjectChat(params: {
  projectSlug: string;
  initialMessages: ChatMessage[];
  onIncoming?: (message: ChatMessage) => void;
}) {
  const { projectSlug, initialMessages, onIncoming } = params;
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seenIds = useRef(new Set(initialMessages.map((m) => m.id)));
  const onIncomingRef = useRef(onIncoming);
  onIncomingRef.current = onIncoming;

  const addMessage = useCallback((message: ChatMessage) => {
    if (seenIds.current.has(message.id)) return;
    seenIds.current.add(message.id);
    setMessages((prev) => [...prev, message]);
    onIncomingRef.current?.(message);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let socket: Socket | null = null;

    async function connect() {
      try {
        const res = await fetch(`/api/projects/${projectSlug}/socket-token`);
        if (!res.ok || cancelled) return;
        const { token, socketUrl } = await res.json();
        if (cancelled) return;
        socket = io(socketUrl, { transports: ['websocket'] });
        socket.on('connect', () => socket?.emit('join', token));
        socket.on('new-message', addMessage);
      } catch {
        // best-effort — the reconciliation poll below still keeps chat working
      }
    }
    connect();

    return () => {
      cancelled = true;
      socket?.disconnect();
    };
  }, [projectSlug, addMessage]);

  useEffect(() => {
    const interval = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/projects/${projectSlug}/messages`);
        if (!res.ok) return;
        const data = await res.json();
        for (const m of data.messages as ChatMessage[]) addMessage(m);
      } catch {
        // transient poll failure — try again next tick
      }
    }, RECONCILE_MS);
    return () => clearInterval(interval);
  }, [projectSlug, addMessage]);

  async function sendText(body: string) {
    if (!body.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectSlug}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: body.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to send message');
        return;
      }
      addMessage(data.message);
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
      const res = await fetch(`/api/projects/${projectSlug}/messages/upload`, { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to send attachment');
        return;
      }
      addMessage(data.message);
    } catch {
      setError('Network error');
    } finally {
      setSending(false);
    }
  }

  return { messages, sending, error, sendText, sendAttachment };
}
