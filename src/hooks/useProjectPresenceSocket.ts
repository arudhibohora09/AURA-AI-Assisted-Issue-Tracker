import { useEffect, useRef } from 'react';
import { io, type Socket } from 'socket.io-client';

export type PresenceHolder = { userId: string; userName: string; updatedAt: string } | null;
export type PresenceEvent = { taskId: string; holder: PresenceHolder };

/** Subscribes to live task-presence events for a project over the existing chat socket. */
export function useProjectPresenceSocket(projectSlug: string, onEvent: (event: PresenceEvent) => void) {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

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
        socket.on('task-presence', (event: PresenceEvent) => onEventRef.current(event));
      } catch {
        // best-effort — presence still works from each page's own heartbeat/initial load
      }
    }
    connect();

    return () => {
      cancelled = true;
      socket?.disconnect();
    };
  }, [projectSlug]);
}
