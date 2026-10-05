import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { AURA_COLORS, CLIENT_COLORS } from '@/lib/theme';
import Logo from '@/components/Logo';
import Avatar from '@/components/Avatar';
import CalendarToggle from '@/components/CalendarToggle';
import ClientChatHead from '@/components/ClientChatHead';
import NotificationBell from '@/components/NotificationBell';

type Props = {
  companyName: string;
  contactName: string;
  companyLogoUrl?: string | null;
  children: ReactNode;
};

export default function BusinessShell({ companyName, contactName, companyLogoUrl, children }: Props) {
  const router = useRouter();

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/business/login');
  }

  return (
    <div style={{ minHeight: '100vh', background: CLIENT_COLORS.bg }}>
      <header style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Logo size={28} />
          <span style={portalPillStyle}>Business Portal</span>
        </div>
        <nav style={{ display: 'flex', gap: 16 }}>
          <Link href="/business" style={navLinkStyle(router.pathname === '/business')} title="Go to the Business Portal home">
            Home
          </Link>
          <Link href="/business/profile" style={navLinkStyle(router.pathname === '/business/profile')} title="Edit your profile, photo and password">
            Profile
          </Link>
        </nav>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 92 }}>
            <CalendarToggle />
          </div>
          <NotificationBell />
          <Link href="/business/profile" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }} title="Open your profile">
            <Avatar name={contactName} src="/api/avatars/me" size={34} />
            <span style={{ lineHeight: 1.2 }}>
              <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: CLIENT_COLORS.ink }}>{contactName}</span>
              <span style={{ fontSize: 11, color: CLIENT_COLORS.muted, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                {companyLogoUrl && <Avatar name={companyName} src={companyLogoUrl} size={14} square />}
                {companyName}
              </span>
            </span>
          </Link>
          <button onClick={logout} style={signOutStyle} title="Sign out of the Business Portal">
            Sign out
          </button>
        </div>
      </header>
      <main style={{ maxWidth: 1000, margin: '0 auto', padding: '28px 24px' }}>{children}</main>
      <ClientChatHead />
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
};

const signOutStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  color: CLIENT_COLORS.primary,
  cursor: 'pointer',
  fontSize: 13,
  fontWeight: 600,
  textDecoration: 'underline',
};

const portalPillStyle: CSSProperties = { background: AURA_COLORS.mint, color: AURA_COLORS.ink, borderRadius: 999, padding: '4px 12px', fontSize: 12, fontWeight: 700 };
