import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { AURA_COLORS, CLIENT_COLORS } from '@/lib/theme';
import Logo from '@/components/Logo';
import Avatar from '@/components/Avatar';
import ProfileMenu from '@/components/ProfileMenu';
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
          <Link href="/business/billing" style={navLinkStyle(router.pathname.startsWith('/business/billing') || router.pathname.startsWith('/business/invoices'))} title="Your plan and invoices">
            Billing
          </Link>
        </nav>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 92 }}>
            <CalendarToggle />
          </div>
          <NotificationBell />
          <ProfileMenu
            name={contactName}
            subtitle={
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                {companyLogoUrl && <Avatar name={companyName} src={companyLogoUrl} size={14} square />}
                {companyName}
              </span>
            }
            signOutTo="/business/login"
            items={[
              { label: 'Profile & password', href: '/business/profile', hint: 'Your photo, company logo and password' },
              { label: 'Billing', href: '/business/billing', hint: 'Your plan and invoices' },
            ]}
          />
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

const portalPillStyle: CSSProperties = { background: AURA_COLORS.mint, color: AURA_COLORS.ink, borderRadius: 999, padding: '4px 12px', fontSize: 12, fontWeight: 700 };
