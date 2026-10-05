import type { CSSProperties } from 'react';
import { useRef, useState } from 'react';
import ProjectChatPanel from '@/components/ProjectChatPanel';
import type { ChatMember, ChatMessage } from '@/hooks/useProjectChat';
import { COLORS } from '@/lib/theme';

type Props = {
  project: { slug: string; name: string };
};

export default function ChatHead({ project }: Props) {
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const [initialMessages, setInitialMessages] = useState<ChatMessage[] | null>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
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
      fetch(`/api/projects/${project.slug}/messages`)
        .then(async (res) => {
          if (!res.ok) return;
          const data = await res.json();
          setInitialMessages(data.messages);
          setMembers(data.members ?? []);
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
            <span>{project.name} Chat</span>
            <button style={closeButtonStyle} onClick={() => setOpen(false)} title="Close chat">
              ×
            </button>
          </div>
          <ProjectChatPanel
            projectSlug={project.slug}
            initialMessages={initialMessages}
            members={members}
            compact
            onIncoming={() => {
              if (!openRef.current) setUnread((u) => u + 1);
            }}
          />
        </div>
      )}
      <button style={bubbleStyle} onClick={handleToggle} aria-label="Open project chat" title={open ? 'Close project chat' : 'Open project chat'}>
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
  background: COLORS.primary,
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
  background: COLORS.danger,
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
  border: `1px solid ${COLORS.border}`,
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
  borderBottom: `1px solid ${COLORS.border}`,
  fontWeight: 600,
  fontSize: 13,
  color: COLORS.ink,
};

const closeButtonStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  cursor: 'pointer',
  fontSize: 18,
  lineHeight: 1,
  color: '#888',
};
