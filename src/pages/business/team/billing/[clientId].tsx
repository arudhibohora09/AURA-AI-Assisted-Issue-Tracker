import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { canManageBilling, canManagePlans, clientEmail } from '@/lib/billing';
import { canAccessClient } from '@/lib/businessAccess';
import {
  CURRENCIES,
  formatMoney,
  INTERVAL_LABELS,
  INVOICE_COLORS,
  INVOICE_LABELS,
  invoiceTotal,
  monthlyEquivalent,
  toMinor,
  type BillingIntervalKey,
  type InvoiceStatusKey,
} from '@/lib/billingTypes';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';
import DateInput from '@/components/DateInput';
import { useFormatDate } from '@/hooks/useCalendarMode';

type PlanOpt = { id: string; name: string; amount: number; currency: string; interval: BillingIntervalKey };

type Props = {
  currentUser: { name: string; role: string };
  client: { id: string; companyName: string; contactName: string; email: string | null };
  plans: PlanOpt[];
  subscription: { planId: string; planName: string; status: 'ACTIVE' | 'CANCELLED'; startedAt: string; cancelledAt: string | null; amount: number; currency: string; interval: BillingIntervalKey } | null;
  events: { id: string; type: string; fromPlanName: string | null; toPlanName: string | null; note: string | null; byName: string | null; createdAt: string }[];
  isManager: boolean;
  invoices: { id: string; number: number; status: InvoiceStatusKey; currency: string; total: number; dueDate: string; sentAt: string | null }[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (!canManageBilling(session.user.role)) return { redirect: { destination: '/business', permanent: false } };

  const id = context.params?.clientId;
  if (typeof id !== 'string') return { notFound: true };

  const client = await prisma.clientProfile.findUnique({
    where: { id },
    include: {
      user: true,
      subscription: { include: { plan: true, events: { orderBy: { createdAt: 'desc' }, include: { by: { select: { name: true } } } } } },
      invoices: { orderBy: { number: 'desc' }, include: { items: true } },
    },
  });
  if (!client || !canAccessClient(session.user, client)) return { notFound: true };

  const plans = await prisma.plan.findMany({ where: { isActive: true }, orderBy: { amount: 'asc' } });
  const sub = client.subscription;

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      isManager: canManagePlans(session.user.role),
      client: { id: client.id, companyName: client.companyName, contactName: client.user.name, email: clientEmail(client.user) },
      plans: plans.map((p) => ({ id: p.id, name: p.name, amount: p.amount, currency: p.currency, interval: p.interval })),
      subscription: sub
        ? { planId: sub.planId, planName: sub.plan.name, status: sub.status, startedAt: sub.startedAt.toISOString(), cancelledAt: sub.cancelledAt?.toISOString() ?? null, amount: sub.plan.amount, currency: sub.plan.currency, interval: sub.plan.interval }
        : null,
      events: (sub?.events ?? []).map((e) => ({ id: e.id, type: e.type, fromPlanName: e.fromPlanName, toPlanName: e.toPlanName, note: e.note, byName: e.by?.name ?? null, createdAt: e.createdAt.toISOString() })),
      invoices: client.invoices.map((i) => ({ id: i.id, number: i.number, status: i.status, currency: i.currency, total: invoiceTotal(i.items), dueDate: i.dueDate.toISOString(), sentAt: i.sentAt?.toISOString() ?? null })),
    },
  };
};

const EVENT_TEXT: Record<string, (e: Props['events'][number]) => string> = {
  STARTED: (e) => `Started on ${e.toPlanName}`,
  UPGRADED: (e) => `Upgraded from ${e.fromPlanName} to ${e.toPlanName}`,
  DOWNGRADED: (e) => `Downgraded from ${e.fromPlanName} to ${e.toPlanName}`,
  CHANGED: (e) => `Switched from ${e.fromPlanName} to ${e.toPlanName}`,
  CANCELLED: (e) => `Cancelled ${e.fromPlanName}`,
  REACTIVATED: (e) => `Reactivated on ${e.toPlanName}`,
};

type Line = { description: string; quantity: string; price: string };

function inDays(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export default function ClientBilling({ currentUser, client, plans, subscription, events, invoices, isManager }: Props) {
  const router = useRouter();
  const fmt = useFormatDate();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [planId, setPlanId] = useState(subscription?.status === 'ACTIVE' ? '' : plans[0]?.id ?? '');
  const [note, setNote] = useState('');

  const [showInvoice, setShowInvoice] = useState(false);
  const [lines, setLines] = useState<Line[]>([{ description: '', quantity: '1', price: '' }]);
  const [currency, setCurrency] = useState<string>(subscription?.currency ?? 'NPR');
  const [dueDate, setDueDate] = useState(inDays(14));
  const [invoiceNotes, setInvoiceNotes] = useState('');

  const active = subscription?.status === 'ACTIVE';
  const chosen = plans.find((p) => p.id === planId);
  const changeLabel = !subscription
    ? 'Start plan'
    : !active
      ? 'Reactivate'
      : chosen
        ? monthlyEquivalent(chosen) > monthlyEquivalent(subscription)
          ? 'Upgrade'
          : monthlyEquivalent(chosen) < monthlyEquivalent(subscription)
            ? 'Downgrade'
            : 'Change plan'
        : 'Change plan';

  async function call(url: string, method: string, body: unknown, done?: (json: Record<string, unknown>) => string | null) {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Something went wrong');
        return false;
      }
      if (done) setInfo(done(json));
      await router.replace(router.asPath);
      return true;
    } catch {
      setError('Network error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function changePlan(e: FormEvent) {
    e.preventDefault();
    if (!planId) return;
    if (await call(`/api/billing/${client.id}/subscription`, 'POST', { action: 'set', planId, note }, () => 'Subscription updated.')) {
      setNote('');
      setPlanId('');
    }
  }

  async function cancelPlan() {
    if (!window.confirm(`Cancel ${client.companyName}'s ${subscription?.planName} subscription?`)) return;
    await call(`/api/billing/${client.id}/subscription`, 'POST', { action: 'cancel', note }, () => 'Subscription cancelled.');
    setNote('');
  }

  function addCurrentPlan() {
    if (!subscription) return;
    setCurrency(subscription.currency);
    setLines((prev) => [...prev.filter((l) => l.description || l.price), { description: `${subscription.planName} plan (per ${INTERVAL_LABELS[subscription.interval]})`, quantity: '1', price: String(subscription.amount / 100) }]);
  }

  async function createInvoice(send: boolean) {
    const items = [];
    for (const l of lines) {
      const unitAmount = toMinor(l.price);
      const quantity = Number(l.quantity);
      if (!l.description.trim() || unitAmount === null || !Number.isInteger(quantity) || quantity < 1) {
        setError('Each line needs a description, a whole quantity and a valid price');
        return;
      }
      items.push({ description: l.description.trim(), quantity, unitAmount });
    }
    const ok = await call(`/api/billing/${client.id}/invoices`, 'POST', { currency, dueDate, notes: invoiceNotes, items, send }, (j) =>
      j.sent ? (j.emailed ? `Invoice #${j.number} sent to ${client.email}.` : `Invoice #${j.number} is visible in the client's portal, but was not emailed (no mail server or client email).`) : `Invoice #${j.number} saved as a draft.`
    );
    if (ok) {
      setShowInvoice(false);
      setLines([{ description: '', quantity: '1', price: '' }]);
      setInvoiceNotes('');
    }
  }

  async function invoiceAction(id: string, action: 'send' | 'paid' | 'void') {
    if (action === 'void' && !window.confirm('Void this invoice? This cannot be undone.')) return;
    await call(`/api/invoices/${id}`, 'PATCH', { action }, (j) => (action === 'send' ? (j.emailed ? 'Invoice emailed.' : 'Invoice marked as sent and visible in the client portal, but not emailed (no mail server or client email).') : null));
  }

  const draftTotal = lines.reduce((s, l) => s + (toMinor(l.price) ?? 0) * (Number(l.quantity) || 0), 0);

  return (
    <BusinessTeamShell currentUser={currentUser}>
      <Link href="/business/team/billing" style={{ color: COLORS.primaryDark, fontSize: 13 }} title="Back to billing">
        ← Billing
      </Link>
      <h1 style={{ color: COLORS.ink, margin: '4px 0 0' }}>{client.companyName}</h1>
      <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>
        {client.contactName} · {client.email ?? 'no email on file'}
      </p>

      {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 8, marginTop: 12 }}>{error}</p>}
      {info && <p style={{ color: COLORS.mintText, background: COLORS.mintTint, padding: '8px 12px', borderRadius: 8, marginTop: 12 }}>{info}</p>}

      <section style={card}>
        <h2 style={h2}>Subscription</h2>
        {subscription ? (
          <p style={{ margin: '8px 0', fontSize: 14 }}>
            <b>{subscription.planName}</b> · {formatMoney(subscription.amount, subscription.currency)} / {INTERVAL_LABELS[subscription.interval]} ·{' '}
            {active ? <span style={{ color: COLORS.mintText }}>Active since {fmt(subscription.startedAt)}</span> : <span style={{ color: COLORS.danger }}>Cancelled {subscription.cancelledAt ? fmt(subscription.cancelledAt) : ''}</span>}
          </p>
        ) : (
          <p style={{ margin: '8px 0', fontSize: 14, color: '#888' }}>This client has no plan yet.</p>
        )}

        {plans.length === 0 ? (
          <p style={{ fontSize: 13, color: '#888' }}>
            Create a plan on the <Link href="/business/team/billing" style={{ color: COLORS.primaryDark }}>Billing page</Link> first.
          </p>
        ) : (
          <form onSubmit={changePlan} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label style={{ ...label, flex: '1 1 220px' }}>
              {active ? 'Move to plan' : 'Plan'}
              <select style={input} value={planId} onChange={(e) => setPlanId(e.target.value)} required>
                {active && <option value="">Choose a plan…</option>}
                {plans
                  .filter((p) => !(active && p.id === subscription?.planId))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatMoney(p.amount, p.currency)} / {INTERVAL_LABELS[p.interval]}
                    </option>
                  ))}
              </select>
            </label>
            <label style={{ ...label, flex: '2 1 240px' }}>
              Note (optional)
              <input style={input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason for the change" />
            </label>
            <button type="submit" style={primary} disabled={busy || !planId}>
              {changeLabel}
            </button>
            {active && isManager && (
              <button type="button" style={{ ...ghost, color: COLORS.danger }} onClick={cancelPlan} disabled={busy}>
                Cancel subscription
              </button>
            )}
          </form>
        )}

        {events.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#6c68a0', marginBottom: 6 }}>HISTORY</div>
            {events.map((e) => (
              <div key={e.id} style={{ fontSize: 13, padding: '6px 0', borderTop: `1px solid ${COLORS.border}` }}>
                {(EVENT_TEXT[e.type] ?? (() => e.type))(e)}
                <span style={{ color: '#888' }}>
                  {' '}
                  · {fmt(e.createdAt)}
                  {e.byName ? ` · ${e.byName}` : ''}
                </span>
                {e.note && <div style={{ color: '#4a4768' }}>“{e.note}”</div>}
              </div>
            ))}
          </div>
        )}
      </section>

      <section style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <h2 style={h2}>Invoices</h2>
          {!showInvoice && (
            <button type="button" style={primary} onClick={() => setShowInvoice(true)}>
              + New invoice
            </button>
          )}
        </div>

        {showInvoice && (
          <div style={{ margin: '12px 0', padding: 14, background: COLORS.cream, borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {lines.map((l, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '3fr 70px 1fr auto', gap: 8, alignItems: 'end' }}>
                <label style={label}>
                  {i === 0 && 'Description'}
                  <input style={input} value={l.description} onChange={(e) => setLines((p) => p.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} placeholder="Website maintenance — October" />
                </label>
                <label style={label}>
                  {i === 0 && 'Qty'}
                  <input style={input} value={l.quantity} inputMode="numeric" onChange={(e) => setLines((p) => p.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
                </label>
                <label style={label}>
                  {i === 0 && 'Unit price'}
                  <input style={input} value={l.price} inputMode="decimal" onChange={(e) => setLines((p) => p.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} placeholder="0.00" />
                </label>
                <button type="button" style={ghost} disabled={lines.length === 1} onClick={() => setLines((p) => p.filter((_, j) => j !== i))} title="Remove this line">
                  ✕
                </button>
              </div>
            ))}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" style={ghost} onClick={() => setLines((p) => [...p, { description: '', quantity: '1', price: '' }])}>
                + Add line
              </button>
              {subscription && (
                <button type="button" style={ghost} onClick={addCurrentPlan}>
                  + Add current plan
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <label style={{ ...label, flex: '1 1 100px' }}>
                Currency
                <select style={input} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label style={{ ...label, flex: '1 1 160px' }}>
                Due date
                <DateInput style={input} value={dueDate} onChange={setDueDate} required />
              </label>
              <div style={{ flex: '1 1 160px', alignSelf: 'end', textAlign: 'right', fontWeight: 700 }}>Total {formatMoney(draftTotal, currency)}</div>
            </div>
            <label style={label}>
              Note to client (optional)
              <textarea style={{ ...input, minHeight: 60 }} value={invoiceNotes} onChange={(e) => setInvoiceNotes(e.target.value)} placeholder="Payment details, thank-you note…" />
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" style={primary} disabled={busy} onClick={() => createInvoice(true)} title="Save and email the invoice to the client">
                Save &amp; send
              </button>
              <button type="button" style={ghost} disabled={busy} onClick={() => createInvoice(false)}>
                Save as draft
              </button>
              <button type="button" style={ghost} onClick={() => setShowInvoice(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
          {invoices.map((inv) => {
            const color = INVOICE_COLORS[inv.status];
            return (
              <div key={inv.id} style={invRow}>
                <b style={{ flex: '0 0 70px' }}>#{inv.number}</b>
                <span style={{ flex: '0 0 90px', borderRadius: 999, padding: '2px 10px', fontSize: 11, fontWeight: 700, textAlign: 'center', color, background: `${color}1A`, border: `1px solid ${color}55` }}>{INVOICE_LABELS[inv.status]}</span>
                <span style={{ flex: '1 1 140px', fontWeight: 700 }}>{formatMoney(inv.total, inv.currency)}</span>
                <span style={{ flex: '1 1 120px', fontSize: 12, color: '#4a4768' }}>Due {fmt(inv.dueDate)}</span>
                <span style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Link href={`/business/team/billing/invoices/${inv.id}`} style={linkBtn}>
                    View
                  </Link>
                  {(inv.status === 'DRAFT' || inv.status === 'SENT') && (
                    <button type="button" style={linkBtn} disabled={busy} onClick={() => invoiceAction(inv.id, 'send')}>
                      {inv.status === 'DRAFT' ? 'Send' : 'Resend'}
                    </button>
                  )}
                  {(inv.status === 'DRAFT' || inv.status === 'SENT') && (
                    <button type="button" style={linkBtn} disabled={busy} onClick={() => invoiceAction(inv.id, 'paid')}>
                      Mark paid
                    </button>
                  )}
                  {isManager && inv.status !== 'PAID' && inv.status !== 'VOID' && (
                    <button type="button" style={{ ...linkBtn, color: COLORS.danger }} disabled={busy} onClick={() => invoiceAction(inv.id, 'void')}>
                      Void
                    </button>
                  )}
                </span>
              </div>
            );
          })}
          {invoices.length === 0 && !showInvoice && <p style={{ color: '#888', fontSize: 14, margin: 0 }}>No invoices yet.</p>}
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
const ghost: CSSProperties = { padding: '9px 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', color: COLORS.ink, fontWeight: 600, fontSize: 13, cursor: 'pointer' };
const linkBtn: CSSProperties = { border: 'none', background: 'none', color: COLORS.primaryDark, cursor: 'pointer', fontSize: 13, padding: 0, textDecoration: 'none' };
const invRow: CSSProperties = { display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', border: `1px solid ${COLORS.border}`, borderRadius: 12, padding: '10px 14px' };
