import type { CSSProperties } from 'react';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import ProjectChatPanel from '@/components/ProjectChatPanel';
import BdChatPanel from '@/components/BdChatPanel';
import type { ChatMember, ChatMessage } from '@/hooks/useProjectChat';
import { COLORS } from '@/lib/theme';

type Lane = 'team' | 'bd';

type Props = {
  project: { slug: string; name: string };
  /** Business development staff only talk to the developers; they are not on the project's own team chat. */
  businessOnly?: boolean;
};

/**
 * The project's docked chat. Each page gets the chat that fits it: the Client page has the business team
 * chat, every other project page has the development team chat. A project lead gets both, side by side.
 */
export default function ChatDock({ project, businessOnly }: Props) {
  const router = useRouter();
  const onClientPage = router.pathname === '/projects/[slug]/client-issues';
  const [isLead, setIsLead] = useState<boolean | null>(businessOnly ? false : null);

  useEffect(() => {
    if (businessOnly) return;
    fetch(`/api/projects/${project.slug}/chat-access`)
      .then((r) => (r.ok ? r.json() : { isLead: false }))
      .then((d) => setIsLead(Boolean(d.isLead)))
      .catch(() => setIsLead(false));
  }, [project.slug, businessOnly]);

  const teamLane = { key: 'team' as Lane, label: 'Dev team', icon: '💬', accent: COLORS.primary, subtitle: `${project.name} team` };
  const bdLane = { key: 'bd' as Lane, label: 'Business team', icon: '🤝', accent: '#0F766E', subtitle: 'Private to developers and business development' };
  const lanes: { key: Lane; label: string; icon: string; accent: string; subtitle: string }[] = businessOnly
    ? [{ key: 'bd', label: 'Developers', icon: '🛠️', accent: '#0F766E', subtitle: `${project.name} developers` }]
    : isLead === null
      ? []
      : isLead
        ? [teamLane, bdLane]
        : onClientPage
          ? [bdLane]
          : [teamLane];

  const [active, setActive] = useState<Lane | null>(null);
  const [unread, setUnread] = useState<Record<Lane, number>>({ team: 0, bd: 0 });
  const [teamLoaded, setTeamLoaded] = useState(false);
  const [teamMessages, setTeamMessages] = useState<ChatMessage[] | null>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const activeRef = useRef(active);
  activeRef.current = active;
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActive(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active]);

  function toggle(lane: Lane) {
    if (active === lane) {
      setActive(null);
      return;
    }
    setActive(lane);
    setUnread((u) => ({ ...u, [lane]: 0 }));
    if (lane === 'team' && !teamLoaded) {
      setTeamLoaded(true);
      fetch(`/api/projects/${project.slug}/messages`)
        .then(async (res) => {
          if (!res.ok) return setTeamMessages([]);
          const data = await res.json();
          setTeamMessages(data.messages);
          setMembers(data.members ?? []);
        })
        .catch(() => setTeamMessages([]));
    }
  }

  // Moving to a page where the open chat is not offered closes it.
  useEffect(() => {
    if (active && !lanes.some((l) => l.key === active)) setActive(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClientPage, isLead]);

  const current = lanes.find((l) => l.key === active) ?? null;
  // Business development staff skip the tab for the team chat, so its panel never mounts for them.
  const hasTeam = lanes.some((l) => l.key === 'team');

  return (
    <div ref={wrapRef} style={{ position: 'fixed', bottom: 0, right: 20, zIndex: 50, display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
      <div style={{ ...panelStyle, display: current ? 'flex' : 'none', borderTop: `3px solid ${current?.accent ?? COLORS.border}` }} role="dialog" aria-label={current?.label}>
        {current && (
          <div style={headerStyle}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: COLORS.ink }}>
                {current.icon} {current.label}
              </div>
              <div style={{ fontSize: 11, color: '#6B6890' }}>{current.subtitle}</div>
            </div>
            <button type="button" onClick={() => setActive(null)} style={closeStyle} title="Minimise" aria-label="Minimise chat">
              ▾
            </button>
          </div>
        )}
        {hasTeam && teamLoaded && teamMessages && (
          <div style={{ display: active === 'team' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <ProjectChatPanel
              projectSlug={project.slug}
              initialMessages={teamMessages}
              members={members}
              compact
              onIncoming={() => {
                if (activeRef.current !== 'team') setUnread((u) => ({ ...u, team: u.team + 1 }));
              }}
            />
          </div>
        )}
        {lanes.some((l) => l.key === 'bd') && (
        <div style={{ display: active === 'bd' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <BdChatPanel slug={project.slug} visible={active === 'bd'} onUnread={(n) => setUnread((u) => ({ ...u, bd: u.bd + n }))} placeholder={businessOnly ? 'Message the developers…' : 'Message the business team…'} />
        </div>
        )}
      </div>

      <div style={barStyle}>
        {lanes.map((l) => {
          const on = active === l.key;
          return (
            <button key={l.key} type="button" onClick={() => toggle(l.key)} style={{ ...tabStyle, background: on ? l.accent : '#fff', color: on ? '#fff' : COLORS.ink, borderColor: on ? l.accent : COLORS.border }} aria-pressed={on} title={l.subtitle}>
              <span aria-hidden="true">{l.icon}</span>
              <span>{l.label}</span>
              {unread[l.key] > 0 && <span style={badgeStyle}>{unread[l.key] > 9 ? '9+' : unread[l.key]}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const barStyle: CSSProperties = { display: 'flex', gap: 8, padding: '8px 0 12px' };
const tabStyle: CSSProperties = { position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 999, border: '1px solid', fontWeight: 700, fontSize: 13, cursor: 'pointer', boxShadow: '0 4px 14px rgba(21,19,43,0.16)', font: 'inherit' };
const badgeStyle: CSSProperties = { minWidth: 18, height: 18, borderRadius: 9, background: '#DC2626', color: '#fff', fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 5px' };
const panelStyle: CSSProperties = { width: 380, height: 500, maxHeight: 'calc(100vh - 110px)', background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: '14px 14px 0 0', boxShadow: '0 -8px 32px rgba(21,19,43,0.16)', flexDirection: 'column', overflow: 'hidden' };
const headerStyle: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderBottom: `1px solid ${COLORS.border}` };
const closeStyle: CSSProperties = { border: 'none', background: 'none', cursor: 'pointer', fontSize: 16, color: '#888', padding: 4 };
