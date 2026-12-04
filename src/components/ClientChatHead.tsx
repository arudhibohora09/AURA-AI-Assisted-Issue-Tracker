import type { CSSProperties } from 'react';
import { useRef, useState } from 'react';
import ClientChatPanel from '@/components/ClientChatPanel';
import { CLIENT_COLORS } from '@/lib/theme';
import type { ClientChatMessage } from '@/lib/clientChat';

export default function ClientChatHead() {
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const [initialMessages, setInitialMessages] = useState<ClientChatMessage[] | null>(null);
  const [mentionCandidates, setMentionCandidates] = useState<{ id: string; name: string }[]>([]);
  const [unread, setUnread] = useState(0);
  const openRef = useRef(open);
  openRef.current = open;

  function handleToggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setUnread(0);
    if (!everOpened) {
      setEverOpened(true);
      fetch('/api/business/messages')
        .then(async (res) => {
          if (!res.ok) return;
          const data = await res.json();
          setInitialMessages(data.messages);
          setMentionCandidates(data.mentionCandidates ?? []);
        })
        .catch(() => {
          setInitialMessages([]);
        });
    }
  }

  return (
    <div style={{ position: 'fixed', bottom: 20, right: 20, zIndex: 50 }}>
      {everOpened && initialMessages && (
        <div style={{ ...panelStyle, display: open ? 'flex' : 'none' }}>
          <div style={headerStyle}>
            <span>Your account manager</span>
            <button style={closeButtonStyle} onClick={() => setOpen(false)} title="Close chat">
              ×
            </button>
          </div>
          <ClientChatPanel
            initialMessages={initialMessages}
            mentionCandidates={mentionCandidates}
            compact
            onIncoming={() => {
              if (!openRef.current) setUnread((u) => u + 1);
            }}
          />
        </div>
      )}
      <button style={bubbleStyle} onClick={handleToggle} aria-label="Open chat with your account manager" title={open ? 'Close chat' : 'Chat with your account manager'}>
        💬
        {unread > 0 && <span style={badgeStyle}>{unread}</span>}
      </button>
    </div>
  );
}

const bubbleStyle: CSSProperties = {
  width: 56,
  height: 56,
  borderRadius: '50%',
  border: 'none',
  background: CLIENT_COLORS.primary,
  color: '#fff',
  fontSize: 24,
  cursor: 'pointer',
  boxShadow: '0 6px 16px rgba(0,0,0,0.2)',
  position: 'relative',
};

const badgeStyle: CSSProperties = {
  position: 'absolute',
  top: -4,
  right: -4,
  background: '#B91C1C',
  color: '#fff',
  fontSize: 11,
  fontWeight: 700,
  borderRadius: 10,
  minWidth: 18,
  height: 18,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '0 4px',
};

const panelStyle: CSSProperties = {
  position: 'absolute',
  bottom: 68,
  right: 0,
  width: 340,
  height: 460,
  background: '#fff',
  border: `1px solid ${CLIENT_COLORS.border}`,
  borderRadius: 10,
  boxShadow: '0 12px 32px rgba(0,0,0,0.18)',
  flexDirection: 'column',
  overflow: 'hidden',
};

const headerStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '10px 12px',
  borderBottom: `1px solid ${CLIENT_COLORS.border}`,
  fontWeight: 600,
  fontSize: 13,
  color: CLIENT_COLORS.ink,
};

const closeButtonStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  cursor: 'pointer',
  fontSize: 18,
  lineHeight: 1,
  color: '#888',
};
