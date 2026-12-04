import type { CSSProperties } from 'react';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { COLORS } from '@/lib/theme';

type NotificationRow = {
  id: string;
  type: 'MENTION' | 'ASSIGNMENT' | 'STATUS_CHANGE' | 'COMMENT' | 'REMINDER';
  message: string;
  link: string;
  isRead: boolean;
  createdAt: string;
};

const POLL_MS = 45000;

function timeAgo(iso: string) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  async function refresh() {
    try {
      const res = await fetch('/api/notifications');
      if (!res.ok) return;
      const data = await res.json();
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // transient poll failure — try again next tick
    }
  }

  useEffect(() => {
    refresh();
    const interval = setInterval(() => {
      if (!document.hidden) refresh();
    }, POLL_MS);
    // Catch up as soon as the person comes back to the tab instead of polling hard in the background.
    const onVisible = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  async function markAllRead() {
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await fetch('/api/notifications/read-all', { method: 'POST' });
  }

  function openNotification(n: NotificationRow) {
    setOpen(false);
    if (!n.isRead) markAllRead();
    router.push(n.link);
  }

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <button style={bellButtonStyle} onClick={() => { if (!open) refresh(); setOpen((o) => !o); }} aria-label="Notifications" title="Open notifications">
        🔔
        {unreadCount > 0 && <span style={badgeStyle}>{unreadCount > 9 ? '9+' : unreadCount}</span>}
      </button>
      {open && (
        <div style={dropdownStyle}>
          <div style={dropdownHeaderStyle}>
            <strong>Notifications</strong>
            {unreadCount > 0 && (
              <button style={markReadStyle} onClick={markAllRead} title="Mark all notifications as read">
                Mark all read
              </button>
            )}
          </div>
          <div style={{ maxHeight: 360, overflowY: 'auto' }}>
            {notifications.map((n) => (
              <button
                key={n.id}
                style={notifRowStyle(n.isRead)}
                onClick={() => openNotification(n)}
                title={`Open: ${n.message}`}
              >
                <div style={{ fontSize: 13 }}>{n.message}</div>
                <div style={{ fontSize: 11, color: '#999', marginTop: 2 }}>{timeAgo(n.createdAt)}</div>
              </button>
            ))}
            {notifications.length === 0 && (
              <p style={{ padding: 16, color: '#aaa', fontSize: 13, margin: 0 }}>No notifications yet.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const bellButtonStyle: CSSProperties = {
  position: 'relative',
  border: 'none',
  background: 'none',
  cursor: 'pointer',
  fontSize: 18,
  lineHeight: 1,
  padding: 6,
};

const badgeStyle: CSSProperties = {
  position: 'absolute',
  top: 0,
  right: 0,
  background: COLORS.mint,
  color: COLORS.ink,
  fontSize: 10,
  fontWeight: 700,
  borderRadius: 8,
  padding: '1px 5px',
  minWidth: 14,
  textAlign: 'center',
};

const dropdownStyle: CSSProperties = {
  position: 'absolute',
  right: 0,
  top: '110%',
  width: 320,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
  zIndex: 20,
};

const dropdownHeaderStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '10px 14px',
  borderBottom: `1px solid ${COLORS.border}`,
  fontSize: 13,
};

const markReadStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  color: COLORS.primaryDark,
  cursor: 'pointer',
  fontSize: 12,
};

function notifRowStyle(isRead: boolean): CSSProperties {
  return {
    display: 'block',
    width: '100%',
    textAlign: 'left',
    padding: '10px 14px',
    border: 'none',
    borderBottom: `1px solid ${COLORS.border}`,
    background: isRead ? '#fff' : '#FFFBEB',
    cursor: 'pointer',
    color: 'inherit',
    font: 'inherit',
  };
}
