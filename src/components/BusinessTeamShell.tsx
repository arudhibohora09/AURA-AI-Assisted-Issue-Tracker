import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { AURA_COLORS, CLIENT_COLORS } from '@/lib/theme';
import Logo from '@/components/Logo';
import ProfileMenu from '@/components/ProfileMenu';
import CalendarToggle from '@/components/CalendarToggle';
import NotificationBell from '@/components/NotificationBell';
import BdChatHead from '@/components/BdChatHead';
import { isBusinessManager } from '@/lib/leadTypes';

type Props = {
  currentUser: { name: string; role: string };
  /** The project the page is about, so its developer chat opens first. */
  chatProjectSlug?: string;
  /** The page has its own developer conversation, so skip the floating one. */
  hideChat?: boolean;
  /** Use the whole page width instead of the centred column. */
  wide?: boolean;
  children: ReactNode;
};

/** Workspace for the business development team: leads and billing, inside the Business area rather than the staff app. */
export default function BusinessTeamShell({ currentUser, chatProjectSlug, hideChat, wide, children }: Props) {
  const router = useRouter();
  const [chatProjects, setChatProjects] = useState<{ slug: string; name: string }[] | null>(null);
  useEffect(() => {
    fetch('/api/business/team/chat-projects')
      .then((r) => (r.ok ? r.json() : { projects: [] }))
      .then((d) => setChatProjects(d.projects))
      .catch(() => setChatProjects([]));
  }, []);
  const orderedChatProjects = chatProjects ? [...chatProjects].sort((a, b) => Number(b.slug === chatProjectSlug) - Number(a.slug === chatProjectSlug)) : [];
  const isAdmin = currentUser.role === 'ADMIN';
  const isManager = isBusinessManager(currentUser.role);
  const roleLabel = isAdmin ? 'Admin' : isManager ? 'Business manager' : 'Business development';

  return (
    <div style={{ minHeight: '100vh', background: CLIENT_COLORS.bg }}>
      <header style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Logo size={28} />
          <span style={portalPillStyle}>Business Development</span>
        </div>
        <nav style={{ display: 'flex', gap: 16 }}>
          <Link href="/business/team/projects" style={navLinkStyle(router.pathname.startsWith('/business/team/projects'))} title="Each project's website enquiries, clients and meetings">
            Projects
          </Link>
          <Link href="/business/team/leads" style={navLinkStyle(router.pathname.startsWith('/business/team/leads'))} title="New-client enquiries from the contact form">
            Leads
          </Link>
          <Link href="/business/team/clients" style={navLinkStyle(router.pathname.startsWith('/business/team/clients'))} title="Client portals">
            Clients
          </Link>
          <Link href="/business/team/billing" style={navLinkStyle(router.pathname.startsWith('/business/team/billing'))} title="Client subscriptions and invoices">
            Billing
          </Link>
          {isAdmin && (
            <Link href="/business/team/directory" style={navLinkStyle(router.pathname.startsWith('/business/team/directory'))} title="Every client company and its portal access">
              Directory
            </Link>
          )}
          {isManager && (
            <Link href="/business/team/members" style={navLinkStyle(router.pathname === '/business/team/members')} title="Manage the business development team">
              Team
            </Link>
          )}
        </nav>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 92 }}>
            <CalendarToggle />
          </div>
          <NotificationBell />
          <ProfileMenu
            name={currentUser.name}
            subtitle={roleLabel}
            signOutTo="/business/login"
            items={[
              { label: 'Account & password', href: '/business/team/account', hint: 'Change your password' },
              ...(isAdmin ? [{ label: 'Back to aura', href: '/dashboard', hint: 'Back to the internal app', external: true }] : []),
            ]}
          />
        </div>
      </header>
      <main style={{ maxWidth: wide ? undefined : 1100, margin: '0 auto', padding: '28px 24px' }}>{children}</main>
      {!hideChat && chatProjects && chatProjects.length > 0 && <BdChatHead projects={orderedChatProjects} title="Developers" />}
    </div>
  );
}

function navLinkStyle(active: boolean): CSSProperties {
  return {
    fontSize: 13,
    fontWeight: active ? 700 : 500,
    color: active ? CLIENT_COLORS.primary : CLIENT_COLORS.muted,
    textDecoration: 'none',
    paddingBottom: 4,
    borderBottom: `2px solid ${active ? AURA_COLORS.mint : 'transparent'}`,
  };
}

const headerStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '14px 28px',
  background: '#fff',
  borderBottom: `1px solid ${CLIENT_COLORS.border}`,
  gap: 16,
  flexWrap: 'wrap',
};

const portalPillStyle: CSSProperties = { background: AURA_COLORS.mint, color: AURA_COLORS.ink, borderRadius: 999, padding: '4px 12px', fontSize: 12, fontWeight: 700 };
