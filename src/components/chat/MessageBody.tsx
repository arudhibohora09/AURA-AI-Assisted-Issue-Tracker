import type { CSSProperties } from 'react';
import { splitMentions, type MentionableUser } from '@/lib/mentions';
import { hostOf, linksIn, splitLinks } from '@/lib/chatFiles';
import { COLORS } from '@/lib/theme';

type Props = {
  body: string;
  mentionables?: MentionableUser[];
  fontSize?: number;
  /** Light text on a dark bubble. */
  onDark?: boolean;
};

/** A message's text: @mentions highlighted, web addresses clickable, and a small card for each link. */
export default function MessageBody({ body, mentionables = [], fontSize = 13, onDark }: Props) {
  const links = linksIn(body).slice(0, 3);
  return (
    <>
      <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize }}>
        {splitMentions(body, mentionables).map((seg, i) =>
          seg.isMention ? (
            <span key={i} style={mentionStyle}>
              {seg.text}
            </span>
          ) : (
            splitLinks(seg.text).map((part, j) =>
              part.href ? (
                <a key={`${i}-${j}`} href={part.href} target="_blank" rel="noopener noreferrer" style={{ color: onDark ? '#fff' : COLORS.primaryDark, textDecoration: 'underline' }}>
                  {part.text}
                </a>
              ) : (
                <span key={`${i}-${j}`}>{part.text}</span>
              )
            )
          )
        )}
      </div>
      {links.map((href) => (
        <a key={href} href={href} target="_blank" rel="noopener noreferrer" style={{ ...cardStyle, background: onDark ? 'rgba(255,255,255,0.14)' : '#fff', color: onDark ? '#fff' : COLORS.ink, borderColor: onDark ? 'rgba(255,255,255,0.3)' : COLORS.border }}>
          <span aria-hidden="true">🔗</span>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontWeight: 700, fontSize: 12 }}>{hostOf(href)}</span>
            <span style={{ display: 'block', fontSize: 11, opacity: 0.75, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{href}</span>
          </span>
        </a>
      ))}
    </>
  );
}

const mentionStyle: CSSProperties = { background: '#FEF3C7', color: '#92400E', borderRadius: 4, padding: '0 3px', fontWeight: 600 };
const cardStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, padding: '6px 10px', borderRadius: 10, border: '1px solid', textDecoration: 'none', maxWidth: 260 };
