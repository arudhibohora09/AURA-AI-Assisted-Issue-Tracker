import type { UploadKind } from '@/lib/chatFiles';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientChatMessage } from '@/lib/clientChat';

const POLL_MS = 5000;

/** Polling-only chat state for the client (business portal) side of a 1:1 thread — no socket, matching how ClientMessage already works. */
export function useClientChat(initialMessages: ClientChatMessage[], onIncoming?: (message: ClientChatMessage) => void) {
  const [messages, setMessages] = useState<ClientChatMessage[]>(initialMessages);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seenIds = useRef(new Set(initialMessages.map((m) => m.id)));
  const onIncomingRef = useRef(onIncoming);
  onIncomingRef.current = onIncoming;

  const addMessage = useCallback((message: ClientChatMessage) => {
    if (seenIds.current.has(message.id)) return;
    seenIds.current.add(message.id);
    setMessages((prev) => [...prev, message]);
    onIncomingRef.current?.(message);
  }, []);

  useEffect(() => {
    const interval = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetch('/api/business/messages');
        if (!res.ok) return;
        const data = await res.json();
        for (const m of data.messages as ClientChatMessage[]) addMessage(m);
      } catch {
        // transient poll failure — try again next tick
      }
    }, POLL_MS);
    return () => clearInterval(interval);
  }, [addMessage]);

  async function sendText(body: string) {
    if (!body.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch('/api/business/messages', {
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
      const res = await fetch('/api/business/messages/upload', { method: 'POST', body: form });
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
