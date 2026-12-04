import type { CSSProperties } from 'react';
import { useState } from 'react';
import { COLORS } from '@/lib/theme';
import BdChatPanel from '@/components/BdChatPanel';

type ProjectRef = { slug: string; name: string };

type Props = {
  /** The project this thread belongs to. Pass `projects` instead to let the person pick (business development). */
  project?: ProjectRef;
  projects?: ProjectRef[];
  /** Header text, e.g. "Business team" for developers or "Developers" for business development. */
  title: string;
  /** Distance from the right edge, so it can sit beside another floating button. */
  right?: number;
};

/** A floating chat between a project's developers and its business development team. Clients are not in it. */
export default function BdChatHead({ project, projects, title, right = 20 }: Props) {
  const options = projects ?? (project ? [project] : []);
  const [slug, setSlug] = useState(project?.slug ?? options[0]?.slug ?? '');
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  if (options.length === 0) return null;

  return (
    <div style={{ position: 'fixed', bottom: 20, right, zIndex: 50 }}>
      <div style={{ ...panelStyle, display: open ? 'flex' : 'none' }} role="dialog" aria-label={title}>
        <div style={headerStyle}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, color: COLORS.ink, fontSize: 14 }}>{title}</div>
            {options.length > 1 ? (
              <select
                value={slug}
                onChange={(e) => {
                  setSlug(e.target.value);
                  setUnread(0);
                }}
                style={selectStyle}
                aria-label="Project"
              >
                {options.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : (
              <div style={{ fontSize: 12, color: '#6B6890' }}>{options[0].name}</div>
            )}
          </div>
          <button type="button" onClick={() => setOpen(false)} style={closeStyle} title="Close">
            ×
          </button>
        </div>
        <p style={noteStyle}>Private to developers and business development. Clients never see this.</p>
        <div style={{ flex: 1, minHeight: 0 }}>
          <BdChatPanel slug={slug} visible={open} onUnread={(n) => setUnread((u) => u + n)} />
        </div>
      </div>
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setUnread(0);
        }}
        style={bubbleButtonStyle}
        aria-label={title}
        title={title}
      >
        🤝
        {unread > 0 && <span style={badgeStyle}>{unread > 9 ? '9+' : unread}</span>}
      </button>
    </div>
  );
}

const bubbleButtonStyle: CSSProperties = { width: 56, height: 56, borderRadius: '50%', border: 'none', background: '#0F766E', color: '#fff', fontSize: 24, cursor: 'pointer', boxShadow: '0 6px 16px rgba(0,0,0,0.2)', position: 'relative' };
const badgeStyle: CSSProperties = { position: 'absolute', top: -4, right: -4, background: '#B91C1C', color: '#fff', fontSize: 11, fontWeight: 700, borderRadius: 10, minWidth: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px' };
const panelStyle: CSSProperties = { position: 'absolute', bottom: 68, right: 0, width: 340, height: 460, background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 14, boxShadow: '0 12px 32px rgba(0,0,0,0.18)', flexDirection: 'column', overflow: 'hidden' };
const headerStyle: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '10px 12px', borderBottom: `1px solid ${COLORS.border}` };
const selectStyle: CSSProperties = { marginTop: 2, maxWidth: 220, fontSize: 12, padding: '2px 4px', border: `1px solid ${COLORS.border}`, borderRadius: 6 };
const closeStyle: CSSProperties = { border: 'none', background: 'none', cursor: 'pointer', fontSize: 20, lineHeight: 1, color: '#888' };
const noteStyle: CSSProperties = { margin: 0, padding: '6px 12px', fontSize: 11, color: '#6B6890', background: '#FAFAFE', borderBottom: `1px solid ${COLORS.border}` };
