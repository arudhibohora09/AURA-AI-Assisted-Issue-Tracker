import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireClient } from '@/lib/auth';
import { formatMoney, INTERVAL_LABELS, INVOICE_COLORS, INVOICE_LABELS, invoiceTotal, type BillingIntervalKey, type InvoiceStatusKey } from '@/lib/billingTypes';
import { CLIENT_COLORS } from '@/lib/theme';
import BusinessShell from '@/components/BusinessShell';
import { useFormatDate } from '@/hooks/useCalendarMode';

type Props = {
  contactName: string;
  companyName: string;
  companyLogoUrl: string | null;
  plan: { name: string; description: string | null; amount: number; currency: string; interval: BillingIntervalKey; status: 'ACTIVE' | 'CANCELLED'; startedAt: string } | null;
  invoices: { id: string; number: number; status: InvoiceStatusKey; currency: string; total: number; dueDate: string }[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireClient(context);
  if ('redirect' in session) return session;

  const profile = await prisma.clientProfile.findUnique({
    where: { userId: session.user.id },
    include: {
      subscription: { include: { plan: true } },
      invoices: { where: { status: { in: ['SENT', 'PAID'] } }, orderBy: { number: 'desc' }, include: { items: true } },
    },
  });
  // Admins previewing the portal have no billing of their own.
  if (!profile) return { redirect: { destination: '/business', permanent: false } };

  const sub = profile.subscription;
  return {
    props: {
      contactName: session.user.name,
      companyName: profile.companyName,
      companyLogoUrl: profile.logoUrl ?? null,
      plan: sub ? { name: sub.plan.name, description: sub.plan.description, amount: sub.plan.amount, currency: sub.plan.currency, interval: sub.plan.interval, status: sub.status, startedAt: sub.startedAt.toISOString() } : null,
      invoices: profile.invoices.map((i) => ({ id: i.id, number: i.number, status: i.status, currency: i.currency, total: invoiceTotal(i.items), dueDate: i.dueDate.toISOString() })),
    },
  };
};

export default function ClientBilling({ contactName, companyName, companyLogoUrl, plan, invoices }: Props) {
  const fmt = useFormatDate();

  return (
    <BusinessShell companyName={companyName} contactName={contactName} companyLogoUrl={companyLogoUrl}>
      <h1 style={{ color: CLIENT_COLORS.ink, margin: 0 }}>Billing</h1>

      <section style={card}>
        <h2 style={h2}>Your plan</h2>
        {plan ? (
          <>
            <div style={{ fontSize: 22, fontWeight: 700, margin: '6px 0 2px', color: CLIENT_COLORS.ink }}>
              {plan.name}{' '}
              <span style={{ fontSize: 13, fontWeight: 600, color: plan.status === 'ACTIVE' ? '#15803D' : '#B91C1C' }}>{plan.status === 'ACTIVE' ? 'Active' : 'Cancelled'}</span>
            </div>
            <div style={{ fontSize: 14 }}>
              {formatMoney(plan.amount, plan.currency)} / {INTERVAL_LABELS[plan.interval]} · since {fmt(plan.startedAt)}
            </div>
            {plan.description && <div style={{ fontSize: 13, color: '#375a70', marginTop: 4 }}>{plan.description}</div>}
            <p style={{ fontSize: 12, color: '#375a70', marginBottom: 0 }}>Want to upgrade, downgrade or cancel? Message your account team and they&apos;ll take care of it.</p>
          </>
        ) : (
          <p style={{ margin: '8px 0 0', fontSize: 14, color: '#375a70' }}>You don&apos;t have a plan yet. Your account team will set one up with you.</p>
        )}
      </section>

      <section style={card}>
        <h2 style={h2}>Invoices</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
          {invoices.map((inv) => {
            const color = INVOICE_COLORS[inv.status];
            return (
              <Link key={inv.id} href={`/business/invoices/${inv.id}`} style={row} title={`Open invoice #${inv.number}`}>
                <b style={{ flex: '0 0 70px' }}>#{inv.number}</b>
                <span style={{ flex: '0 0 80px', borderRadius: 999, padding: '2px 10px', fontSize: 11, fontWeight: 700, textAlign: 'center', color, background: `${color}1A`, border: `1px solid ${color}55` }}>{INVOICE_LABELS[inv.status]}</span>
                <span style={{ flex: '1 1 140px', fontWeight: 700 }}>{formatMoney(inv.total, inv.currency)}</span>
                <span style={{ flex: '1 1 120px', fontSize: 12, color: '#375a70' }}>Due {fmt(inv.dueDate)}</span>
                <span style={{ color: CLIENT_COLORS.primary, fontSize: 13, fontWeight: 600 }}>View →</span>
              </Link>
            );
          })}
          {invoices.length === 0 && <p style={{ margin: 0, fontSize: 14, color: '#375a70' }}>No invoices yet.</p>}
        </div>
      </section>
    </BusinessShell>
  );
}

const card: CSSProperties = { marginTop: 16, padding: 22, background: '#fff', border: `1px solid ${CLIENT_COLORS.border}`, borderRadius: 20 };
const h2: CSSProperties = { fontSize: 15, color: CLIENT_COLORS.ink, margin: 0 };
const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', border: `1px solid ${CLIENT_COLORS.border}`, borderRadius: 12, padding: '10px 14px', textDecoration: 'none', color: 'inherit' };
