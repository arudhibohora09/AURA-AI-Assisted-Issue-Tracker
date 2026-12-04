import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { COLORS } from '@/lib/theme';
import Avatar from '@/components/Avatar';

export type ProfileMenuItem = { label: string; href: string; hint?: string; external?: boolean };

type Props = {
  name: string;
  /** Under the name in the header: a role, company or email. */
  subtitle?: ReactNode;
  items: ProfileMenuItem[];
  /** Where to go after signing out. */
  signOutTo: string;
  avatarSrc?: string | null;
  avatarRing?: boolean;
};

/** The avatar in the top bar opens this menu: the person's links, then Sign out. */
export default function ProfileMenu({ name, subtitle, items, signOutTo, avatarSrc = '/api/avatars/me', avatarRing }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => setOpen(false), [router.asPath]);

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push(signOutTo);
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} style={triggerStyle} title="Your account">
        <Avatar name={name} src={avatarSrc} size={34} style={avatarRing ? { boxShadow: `0 0 0 2px #fff, 0 0 0 4px ${COLORS.mint}` } : undefined} />
        <span style={{ textAlign: 'left', lineHeight: 1.2 }}>
          <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: COLORS.ink }}>{name}</span>
          {subtitle && <span style={{ display: 'block', fontSize: 11, color: '#6B6890' }}>{subtitle}</span>}
        </span>
        <span aria-hidden="true" style={{ fontSize: 10, color: '#6B6890', transform: open ? 'rotate(180deg)' : undefined }}>
          ▾
        </span>
      </button>

      {open && (
        <div role="menu" style={panelStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderBottom: `1px solid ${COLORS.border}` }}>
            <Avatar name={name} src={avatarSrc} size={40} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: COLORS.ink, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</div>
              {subtitle && <div style={{ fontSize: 12, color: '#6B6890' }}>{subtitle}</div>}
            </div>
          </div>
          <div style={{ padding: 6 }}>
            {items.map((item) => (
              <Link key={item.href} href={item.href} role="menuitem" style={itemStyle} title={item.hint}>
                <span>{item.label}</span>
                {item.external && <span aria-hidden="true">↗</span>}
              </Link>
            ))}
          </div>
          <div style={{ padding: 6, borderTop: `1px solid ${COLORS.border}` }}>
            <button type="button" role="menuitem" onClick={signOut} style={{ ...itemStyle, width: '100%', border: 'none', background: 'none', cursor: 'pointer', color: COLORS.danger, font: 'inherit', fontSize: 14, fontWeight: 600, textAlign: 'left' }}>
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const triggerStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '4px 8px', borderRadius: 12, border: '1px solid transparent', background: 'transparent', cursor: 'pointer', font: 'inherit' };

const panelStyle: CSSProperties = {
  position: 'absolute',
  right: 0,
  top: 'calc(100% + 8px)',
  width: 260,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 14,
  boxShadow: '0 16px 40px rgba(21,19,43,0.16)',
  zIndex: 50,
};

const itemStyle: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '9px 10px', borderRadius: 8, color: COLORS.ink, textDecoration: 'none', fontSize: 14, fontWeight: 500, boxSizing: 'border-box' };
