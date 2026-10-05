import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { COLORS } from '@/lib/theme';
import NotificationBell from '@/components/NotificationBell';
import ChatHead from '@/components/ChatHead';
import CalendarToggle from '@/components/CalendarToggle';
import Logo from '@/components/Logo';
import Avatar from '@/components/Avatar';

type Props = {
  currentUser: { name: string; role: string };
  project?: { slug: string; name: string };
  children: ReactNode;
};

export default function AppShell({ currentUser, project, children }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState(typeof router.query.q === 'string' ? router.query.q : '');

  const insideProject = router.pathname.startsWith('/projects/[slug]');
  const routeSlug = typeof router.query.slug === 'string' ? router.query.slug : null;
  const inBusinessDirectory = router.pathname === '/admin/business';
  const inUserAdmin = router.pathname === '/admin/users';
  const inClientSection = router.pathname.startsWith('/projects/[slug]/clients');
  // The team's group chat is kept out of the client section entirely — client
  // conversations are a separate, lead-only channel and shouldn't bleed into it.
  const showChatHead = Boolean(project) && router.pathname !== '/projects/[slug]/chat' && !inClientSection;

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
  }

  function submitSearch(e: FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    if (inBusinessDirectory) {
      router.push(`/admin/business?q=${encodeURIComponent(query.trim())}`);
    } else if (inUserAdmin) {
      router.push(`/admin/users?q=${encodeURIComponent(query.trim())}`);
    } else if (insideProject && routeSlug) {
      router.push(`/projects/${routeSlug}?q=${encodeURIComponent(query.trim())}`);
    } else {
      router.push(`/projects?q=${encodeURIComponent(query.trim())}`);
    }
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <aside style={sidebarStyle}>
        <div style={logoStyle}>
          <Logo tone="dark" size={30} />
        </div>
        <nav style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Link href="/dashboard" style={navLinkStyle(router.pathname === '/dashboard')} title="Go to your dashboard">
            Dashboard
          </Link>
          <Link href="/projects" style={navLinkStyle(router.pathname.startsWith('/projects') && !router.pathname.includes('/sprints'))} title="View all projects">
            Projects
          </Link>
          <Link href="/sprints" style={navLinkStyle(router.pathname.includes('/sprints'))} title="View sprint planning">
            Sprint Plan
          </Link>
          <Link href="/reports" style={navLinkStyle(router.pathname === '/reports')} title="View project reports">
            Project Report
          </Link>
          <Link href="/settings" style={navLinkStyle(router.pathname === '/settings')} title="Reminders and preferences">
            Settings
          </Link>
          {currentUser.role === 'ADMIN' && (
            <>
              <Link href="/admin/users" style={navLinkStyle(router.pathname.startsWith('/admin/users'))} title="Manage users">
                Users
              </Link>
              <Link href="/admin/business" style={navLinkStyle(router.pathname.startsWith('/admin/business'))} title="View the business directory">
                Business Directory
              </Link>
              <a href="/business" style={navLinkStyle(false)} title="Open the Business Portal in a new area">
                Business Portal ↗
              </a>
            </>
          )}
        </nav>
      </aside>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <header style={topbarStyle}>
          <form onSubmit={submitSearch} style={{ display: 'flex', gap: 6 }}>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                inBusinessDirectory
                  ? 'Search clients…'
                  : inUserAdmin
                    ? 'Search users…'
                    : insideProject
                      ? 'Search tickets in this project…'
                      : 'Search projects…'
              }
              style={searchInputStyle}
            />
            <button type="submit" style={searchButtonStyle} title="Search">
              Search
            </button>
          </form>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 92 }}>
              <CalendarToggle />
            </div>
            <NotificationBell />
            <Link href="/users/me" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }} title="Open your profile">
              <Avatar name={currentUser.name} src="/api/avatars/me" size={34} style={{ boxShadow: `0 0 0 2px #fff, 0 0 0 4px ${COLORS.mint}`, margin: '0 4px' }} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: COLORS.ink }}>{currentUser.name}</div>
                <div style={{ fontSize: 11, color: '#888' }}>{currentUser.role}</div>
              </div>
            </Link>
            <button style={signOutStyle} onClick={logout} title="Sign out">
              Sign out
            </button>
          </div>
        </header>
        <main style={{ flex: 1, padding: '24px 32px' }}>{children}</main>
      </div>
      {showChatHead && project && <ChatHead project={project} />}
    </div>
  );
}

const sidebarStyle: CSSProperties = {
  width: 220,
  flexShrink: 0,
  background: COLORS.ink,
  color: '#fff',
  padding: '22px 16px',
  position: 'sticky',
  top: 0,
  height: '100vh',
  alignSelf: 'flex-start',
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
    padding: '11px 14px',
    borderRadius: 12,
    background: active ? COLORS.primary : 'rgba(255,255,255,0.06)',
    boxShadow: active ? '0 8px 20px rgba(91,75,255,0.35)' : 'none',
  };
}

const topbarStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '12px 32px',
  borderBottom: `1px solid ${COLORS.border}`,
  background: '#fff',
  position: 'sticky',
  top: 0,
  zIndex: 20,
};

const signOutStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  color: COLORS.primary,
  cursor: 'pointer',
  fontSize: 13,
  fontWeight: 600,
  textDecoration: 'underline',
  padding: 0,
};

const searchInputStyle: CSSProperties = {
  width: 280,
  padding: '9px 16px',
  borderRadius: 999,
  border: `1px solid ${COLORS.border}`,
  background: COLORS.cream,
  fontSize: 13,
};

const searchButtonStyle: CSSProperties = {
  padding: '9px 20px',
  borderRadius: 999,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
  fontSize: 13,
  fontWeight: 600,
};
