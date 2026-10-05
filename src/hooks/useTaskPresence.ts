import { useEffect, useState } from 'react';
import { useProjectPresenceSocket } from './useProjectPresenceSocket';
import type { PresenceHolder } from './useProjectPresenceSocket';

const HEARTBEAT_MS = 15_000;

/**
 * Claims (or observes) presence on a single task while its detail page is open. If
 * someone else already holds a fresh presence, this stays a read-only observer — the
 * "collision avoidance" is: you see who has it and go work something else instead.
 */
export function useTaskPresence(params: {
  projectSlug: string;
  taskId: string;
  currentUserId: string;
  initialHolder: PresenceHolder;
}) {
  const { projectSlug, taskId, currentUserId, initialHolder } = params;
  const [holder, setHolder] = useState<PresenceHolder>(initialHolder);

  useProjectPresenceSocket(projectSlug, (event) => {
    if (event.taskId === taskId) setHolder(event.holder);
  });

  useEffect(() => {
    let cancelled = false;

    async function heartbeat() {
      try {
        const res = await fetch(`/api/tasks/${taskId}/presence`, { method: 'POST' });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        setHolder(data.holder);
      } catch {
        // transient — next heartbeat retries
      }
    }

    heartbeat();
    const interval = setInterval(heartbeat, HEARTBEAT_MS);

    function release() {
      fetch(`/api/tasks/${taskId}/presence`, { method: 'DELETE', keepalive: true }).catch(() => {});
    }
    window.addEventListener('beforeunload', release);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener('beforeunload', release);
      release();
    };
  }, [taskId]);

  const isHeldByOther = holder !== null && holder.userId !== currentUserId;

  return { holder, isHeldByOther };
}
