import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { canManageBilling, canManagePlans } from '@/lib/billing';
import { clientScope } from '@/lib/businessAccess';
import { CURRENCIES, formatMoney, INTERVAL_LABELS, invoiceTotal, toMinor, type BillingIntervalKey } from '@/lib/billingTypes';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';

type PlanRow = { id: string; name: string; description: string | null; amount: number; currency: string; interval: BillingIntervalKey; isActive: boolean; clients: number };
type ClientRow = { id: string; companyName: string; contactName: string; planName: string | null; subscriptionStatus: 'ACTIVE' | 'CANCELLED' | null; outstanding: { currency: string; amount: number }[] };

type Props = {
  currentUser: { name: string; role: string };
  plans: PlanRow[];
  clients: ClientRow[];
  isManager: boolean;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (!canManageBilling(session.user.role)) return { redirect: { destination: '/business', permanent: false } };

  const [plans, clients] = await Promise.all([
    prisma.plan.findMany({ orderBy: [{ isActive: 'desc' }, { amount: 'asc' }], include: { _count: { select: { subscriptions: { where: { status: 'ACTIVE' } } } } } }),
    prisma.clientProfile.findMany({
      where: clientScope(session.user),
      orderBy: { companyName: 'asc' },
      include: {
        user: { select: { name: true } },
        subscription: { include: { plan: { select: { name: true } } } },
        invoices: { where: { status: 'SENT' }, include: { items: true } },
      },
    }),
  ]);

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      plans: plans.map((p) => ({ id: p.id, name: p.name, description: p.description, amount: p.amount, currency: p.currency, interval: p.interval, isActive: p.isActive, clients: p._count.subscriptions })),
      isManager: canManagePlans(session.user.role),
      clients: clients.map((c) => {
        // Sent-but-unpaid invoices, totalled per currency.
        const owed = new Map<string, number>();
        for (const inv of c.invoices) owed.set(inv.currency, (owed.get(inv.currency) ?? 0) + invoiceTotal(inv.items));
        return {
          id: c.id,
          companyName: c.companyName,
          contactName: c.user.name,
          planName: c.subscription?.plan.name ?? null,
          subscriptionStatus: c.subscription?.status ?? null,
          outstanding: [...owed].map(([currency, amount]) => ({ currency, amount })),
        };
      }),
    },
  };
};

export default function Billing({ currentUser, plans, clients, isManager }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState<PlanRow | 'new' | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState<string>('NPR');
  const [interval, setInterval] = useState<BillingIntervalKey>('MONTHLY');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');

  function openForm(plan: PlanRow | 'new') {
    setEditing(plan);
    setError(null);
    if (plan === 'new') {
      setName('');
      setDescription('');
      setPrice('');
      setCurrency('NPR');
      setInterval('MONTHLY');
    } else {
      setName(plan.name);
      setDescription(plan.description ?? '');
      setPrice(String(plan.amount / 100));
      setCurrency(plan.currency);
      setInterval(plan.interval);
    }
  }

  async function savePlan(e: FormEvent) {
    e.preventDefault();
    const amount = toMinor(price);
    if (amount === null) {
      setError('Enter a valid price');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(editing === 'new' ? '/api/plans' : `/api/plans/${(editing as PlanRow).id}`, {
        method: editing === 'new' ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, amount, currency, interval }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to save the plan');
        return;
      }
      setEditing(null);
      await router.replace(router.asPath);
    } catch {
      setError('Network error');
    } finally {
      setSaving(false);
    }
  }

  async function setActive(plan: PlanRow, isActive: boolean) {
    setError(null);
    const res = await fetch(`/api/plans/${plan.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive }) });
    if (!res.ok) {
      setError((await res.json()).error || 'Failed to update the plan');
      return;
    }
    await router.replace(router.asPath);
  }

  const t = text.trim().toLowerCase();
  const shown = clients.filter((c) => !t || `${c.companyName} ${c.contactName}`.toLowerCase().includes(t));

  return (
    <BusinessTeamShell currentUser={currentUser}>
      <h1 style={{ color: COLORS.ink, margin: 0, fontSize: 36 }}>Billing</h1>
      <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>Subscription packages, each client&apos;s plan, and their invoices.</p>

      {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 8, marginTop: 12 }}>{error}</p>}

      <section style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <h2 style={h2}>Plans</h2>
          {isManager && !editing && (
            <button type="button" style={primary} onClick={() => openForm('new')}>
              + New plan
            </button>
          )}
        </div>

        {editing && (
          <form onSubmit={savePlan} style={{ display: 'flex', flexDirection: 'column', gap: 10, margin: '12px 0', padding: 14, background: COLORS.cream, borderRadius: 12 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <label style={{ ...label, flex: '2 1 200px' }}>
                Plan name
                <input style={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Growth" required />
              </label>
              <label style={{ ...label, flex: '1 1 120px' }}>
                Price
                <input style={input} value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="5000" required />
              </label>
              <label style={{ ...label, flex: '1 1 100px' }}>
                Currency
                <select style={input} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label style={{ ...label, flex: '1 1 120px' }}>
                Billed
                <select style={input} value={interval} onChange={(e) => setInterval(e.target.value as BillingIntervalKey)}>
                  <option value="MONTHLY">Monthly</option>
                  <option value="YEARLY">Yearly</option>
                </select>
              </label>
            </div>
            <label style={label}>
              What&apos;s included (optional)
              <input style={input} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Up to 5 users, priority support" />
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" style={primary} disabled={saving}>
                {saving ? 'Saving…' : editing === 'new' ? 'Create plan' : 'Save plan'}
              </button>
              <button type="button" style={ghost} onClick={() => setEditing(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12, marginTop: 12 }}>
          {plans.map((p) => (
            <div key={p.id} style={{ ...planCard, opacity: p.isActive ? 1 : 0.6 }}>
              <div style={{ fontWeight: 700, color: COLORS.ink }}>
                {p.name} {!p.isActive && <span style={{ fontSize: 11, color: '#888' }}>(retired)</span>}
              </div>
              <div style={{ fontSize: 20, fontWeight: 700, margin: '4px 0' }}>
                {formatMoney(p.amount, p.currency)} <span style={{ fontSize: 12, fontWeight: 400, color: '#4a4768' }}>/ {INTERVAL_LABELS[p.interval]}</span>
              </div>
              {p.description && <div style={{ fontSize: 12, color: '#4a4768' }}>{p.description}</div>}
              <div style={{ fontSize: 12, color: '#4a4768', marginTop: 6 }}>
                {p.clients} active client{p.clients === 1 ? '' : 's'}
              </div>
              {isManager && <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                <button type="button" style={linkBtn} onClick={() => openForm(p)}>
                  Edit
                </button>
                <button type="button" style={linkBtn} onClick={() => setActive(p, !p.isActive)}>
                  {p.isActive ? 'Retire' : 'Restore'}
                </button>
              </div>}
            </div>
          ))}
          {plans.length === 0 && <p style={{ color: '#888', fontSize: 14, margin: 0 }}>{isManager ? 'No plans yet. Create the packages you offer, then assign one to each client.' : 'No plans yet. The business manager creates the packages you can offer.'}</p>}
        </div>
      </section>

      <section style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h2 style={h2}>Clients</h2>
          <input style={{ ...input, maxWidth: 260 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Search clients" />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
          {shown.map((c) => (
            <Link key={c.id} href={`/business/team/billing/${c.id}`} style={row} title={`Manage ${c.companyName}`}>
              <div style={{ flex: '1 1 200px' }}>
                <b style={{ color: COLORS.ink }}>{c.companyName}</b>
                <div style={{ fontSize: 12, color: '#4a4768' }}>{c.contactName}</div>
              </div>
              <div style={{ flex: '1 1 160px', fontSize: 13 }}>
                {c.planName ? (
                  <>
                    {c.planName}
                    {c.subscriptionStatus === 'CANCELLED' && <span style={{ color: COLORS.danger }}> · cancelled</span>}
                  </>
                ) : (
                  <span style={{ color: '#888' }}>No plan</span>
                )}
              </div>
              <div style={{ flex: '1 1 160px', fontSize: 13, color: c.outstanding.length ? '#92400E' : '#888' }}>
                {c.outstanding.length ? `Owes ${c.outstanding.map((o) => formatMoney(o.amount, o.currency)).join(', ')}` : 'Nothing owed'}
              </div>
              <span style={{ color: COLORS.primary, fontWeight: 700, fontSize: 13 }}>Manage →</span>
            </Link>
          ))}
          {shown.length === 0 && <p style={{ color: '#888', fontSize: 14, margin: 0 }}>{clients.length ? 'No clients match.' : 'No clients yet. Turn a lead into a client portal first.'}</p>}
        </div>
      </section>
    </BusinessTeamShell>
  );
}

const card: CSSProperties = { background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 20, marginTop: 18 };
const h2: CSSProperties = { fontSize: 16, color: COLORS.ink, margin: 0 };
const label: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#444' };
const input: CSSProperties = { padding: '9px 12px', borderRadius: 10, border: `1px solid ${COLORS.border}`, font: 'inherit', background: '#fff', width: '100%', boxSizing: 'border-box' };
const primary: CSSProperties = { padding: '9px 18px', borderRadius: 999, border: 'none', background: COLORS.primary, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' };
const ghost: CSSProperties = { padding: '9px 18px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', color: COLORS.ink, fontWeight: 600, fontSize: 13, cursor: 'pointer' };
const linkBtn: CSSProperties = { border: 'none', background: 'none', color: COLORS.primaryDark, cursor: 'pointer', fontSize: 12, padding: 0 };
const planCard: CSSProperties = { border: `1px solid ${COLORS.border}`, borderRadius: 14, padding: 14 };
const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', border: `1px solid ${COLORS.border}`, borderRadius: 14, padding: '12px 16px', textDecoration: 'none', color: 'inherit' };
