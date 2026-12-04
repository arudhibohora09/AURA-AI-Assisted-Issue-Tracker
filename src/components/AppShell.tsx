import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { COLORS } from '@/lib/theme';
import NotificationBell from '@/components/NotificationBell';
import ChatDock from '@/components/ChatDock';
import CalendarToggle from '@/components/CalendarToggle';
import Logo from '@/components/Logo';
import ProfileMenu from '@/components/ProfileMenu';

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
  const inUserAdmin = router.pathname === '/admin/users';
  const showChatHead = Boolean(project) && router.pathname !== '/projects/[slug]/chat';

  function submitSearch(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    // An empty box clears the filter instead of keeping the old query.
    const suffix = q ? `?q=${encodeURIComponent(q)}` : '';
    if (inUserAdmin) {
      router.push(`/admin/users${suffix}`);
    } else if (insideProject && routeSlug) {
      router.push(`/projects/${routeSlug}${suffix}`);
    } else {
      router.push(`/projects${suffix}`);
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
          <Link href="/files" style={navLinkStyle(router.pathname === '/files')} title="Every file you have shared">
            My files
          </Link>
          <Link href="/timelog" style={navLinkStyle(router.pathname === '/timelog')} title="Time log details by project and person">
            Time Log
          </Link>
          <Link href="/settings" style={navLinkStyle(router.pathname === '/settings')} title="Reminders and preferences">
            Settings
          </Link>
          {currentUser.role === 'ADMIN' && (
            <>
              <Link href="/admin/users" style={navLinkStyle(router.pathname.startsWith('/admin/users'))} title="Manage users">
                Users
              </Link>
              <a href="/business/team" style={navLinkStyle(false)} title="Leads, clients, billing and the team, all in the Business Development area">
                Business Team ↗
              </a>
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
                inUserAdmin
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
            <ProfileMenu
              name={currentUser.name}
              subtitle={currentUser.role}
              avatarRing
              signOutTo="/login"
              items={[
                { label: 'My profile', href: '/users/me', hint: 'Your photo and details' },
                { label: 'Settings', href: '/settings', hint: 'Reminders, calendar, work days and password' },
              ]}
            />
          </div>
        </header>
        {/* Leave room under the content so the floating chat buttons never sit on top of the last controls. */}
        <main style={{ flex: 1, padding: '24px 32px', paddingBottom: showChatHead && project && currentUser.role !== 'CLIENT' ? 96 : 24 }}>{children}</main>
      </div>
      {showChatHead && project && currentUser.role !== 'CLIENT' && <ChatDock project={project} businessOnly={currentUser.role === 'SALES' || currentUser.role === 'BUSINESS_MANAGER'} />}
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
