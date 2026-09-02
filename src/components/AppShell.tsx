import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { COLORS } from '@/lib/theme';
import NotificationBell from '@/components/NotificationBell';

type Props = {
  currentUser: { name: string; role: string };
  children: ReactNode;
};

export default function AppShell({ currentUser, children }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState(typeof router.query.q === 'string' ? router.query.q : '');

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
  }

  function submitSearch(e: FormEvent) {
    e.preventDefault();
    if (query.trim()) router.push(`/search?q=${encodeURIComponent(query.trim())}`);
  }

  const initials = currentUser.name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <aside style={sidebarStyle}>
        <div style={logoStyle}>
          <span style={{ color: COLORS.primary }}>Bug</span>
          <span style={{ color: '#fff' }}>Flow</span>
        </div>
        <nav style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Link href="/dashboard" style={navLinkStyle(router.pathname === '/dashboard')}>
            Dashboard
          </Link>
          <Link href="/projects" style={navLinkStyle(router.pathname.startsWith('/projects'))}>
            Projects
          </Link>
          <Link href="/reports" style={navLinkStyle(router.pathname === '/reports')}>
            Project Report
          </Link>
        </nav>
      </aside>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <header style={topbarStyle}>
          <form onSubmit={submitSearch} style={{ display: 'flex' }}>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tickets…"
              style={searchInputStyle}
            />
          </form>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <NotificationBell />
            <div style={avatarStyle}>{initials}</div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.ink }}>{currentUser.name}</div>
              <div style={{ fontSize: 11, color: '#888' }}>{currentUser.role}</div>
            </div>
            <button style={signOutStyle} onClick={logout}>
              Sign out
            </button>
          </div>
        </header>
        <main style={{ flex: 1, padding: '24px 32px' }}>{children}</main>
      </div>
    </div>
  );
}

const sidebarStyle: CSSProperties = {
  width: 220,
  flexShrink: 0,
  background: COLORS.ink,
  color: '#fff',
  padding: '20px 18px',
};

const logoStyle: CSSProperties = {
  fontFamily: 'var(--font-heading)',
  fontWeight: 700,
  fontSize: 20,
};

function navLinkStyle(active: boolean): CSSProperties {
  return {
    color: active ? '#fff' : 'rgba(255,255,255,0.75)',
    textDecoration: 'none',
    fontSize: 14,
    fontWeight: active ? 600 : 400,
    padding: '8px 10px',
    borderRadius: 6,
    background: active ? COLORS.primary : 'rgba(255,255,255,0.08)',
  };
}

const topbarStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '14px 32px',
  borderBottom: `1px solid ${COLORS.border}`,
  background: '#fff',
};

const avatarStyle: CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: '50%',
  background: COLORS.primary,
  color: '#fff',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: 12,
  fontWeight: 700,
};

const signOutStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  color: COLORS.primaryDark,
  cursor: 'pointer',
  fontSize: 13,
  padding: 0,
};

const searchInputStyle: CSSProperties = {
  width: 280,
  padding: '7px 12px',
  borderRadius: 20,
  border: `1px solid ${COLORS.border}`,
  background: '#f7f5f2',
  fontSize: 13,
};
