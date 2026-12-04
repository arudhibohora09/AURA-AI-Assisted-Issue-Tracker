import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { isBusinessManager } from '@/lib/leadTypes';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';

type Member = { id: string; name: string; email: string; role: 'SALES' | 'BUSINESS_MANAGER'; isActive: boolean; leads: number; clients: number };

type Props = {
  currentUser: { id: string; name: string; role: string };
  members: Member[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (!isBusinessManager(session.user.role)) return { redirect: { destination: '/business/team', permanent: false } };

  const users = await prisma.user.findMany({
    where: { role: { in: ['SALES', 'BUSINESS_MANAGER'] } },
    orderBy: [{ role: 'desc' }, { name: 'asc' }],
    select: { id: true, name: true, email: true, role: true, isActive: true, _count: { select: { ownedLeads: true, ownedClients: true } } },
  });

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      members: users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role as Member['role'], isActive: u.isActive, leads: u._count.ownedLeads, clients: u._count.ownedClients })),
    },
  };
};

export default function TeamMembers({ currentUser, members: initial }: Props) {
  const isAdmin = currentUser.role === 'ADMIN';
  const [members, setMembers] = useState(initial);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'SALES' | 'BUSINESS_MANAGER'>('SALES');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<{ name: string; email: string; password: string } | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/business/team/members', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim(), email: email.trim(), role: isAdmin ? role : 'SALES' }) });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to create the account');
        return;
      }
      setMembers((m) => [...m, { ...json.user, leads: 0, clients: 0 }]);
      setCredentials({ name: json.user.name, email: json.user.email, password: json.temporaryPassword });
      setName('');
      setEmail('');
    } catch {
      setError('Network error');
    } finally {
      setCreating(false);
    }
  }

  async function act(m: Member, action: 'reset' | 'activate' | 'deactivate') {
    if (action === 'reset' && !window.confirm(`Reset ${m.name}'s password? Their current password stops working.`)) return;
    setError(null);
    const res = await fetch(`/api/business/team/members/${m.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Something went wrong');
      return;
    }
    if (action === 'reset') setCredentials({ name: m.name, email: m.email, password: json.temporaryPassword });
    else setMembers((list) => list.map((x) => (x.id === m.id ? { ...x, isActive: json.isActive } : x)));
  }

  return (
    <BusinessTeamShell currentUser={currentUser}>
      <h1 style={{ color: COLORS.ink, margin: 0, fontSize: 32 }}>Team</h1>
      <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>
        Business development accounts sign in at <b>/business/login</b>. Members work their own leads and clients; the manager sees and assigns everything.
      </p>

      {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 8, marginTop: 12 }}>{error}</p>}
      {credentials && (
        <div style={{ ...card, borderColor: COLORS.mint }}>
          <b style={{ color: COLORS.ink }}>Sign-in details for {credentials.name}</b>
          <p style={{ margin: '6px 0 0', fontSize: 13 }}>
            Username: <b>{credentials.email}</b> · Temporary password: <b>{credentials.password}</b>
          </p>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: '#4a4768' }}>Share these with them yourself. The password is shown only once.</p>
        </div>
      )}

      <section style={card}>
        <h2 style={h2}>Add a {isAdmin ? 'team member' : 'member'}</h2>
        <form onSubmit={create} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 10 }}>
          <label style={{ ...label, flex: '1 1 200px' }}>
            Full name
            <input style={input} value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label style={{ ...label, flex: '1 1 240px' }}>
            Login email
            <input type="email" style={input} value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          {isAdmin && (
            <label style={{ ...label, flex: '0 1 170px' }}>
              Role
              <select style={input} value={role} onChange={(e) => setRole(e.target.value as 'SALES' | 'BUSINESS_MANAGER')}>
                <option value="SALES">Member</option>
                <option value="BUSINESS_MANAGER">Business manager</option>
              </select>
            </label>
          )}
          <button type="submit" style={primary} disabled={creating}>
            {creating ? 'Creating…' : 'Create account'}
          </button>
        </form>
      </section>

      <section style={card}>
        <h2 style={h2}>People ({members.length})</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
          {members.map((m) => {
            // A manager can't act on another manager; only an admin can.
            const editable = isAdmin || m.role === 'SALES';
            return (
              <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', border: `1px solid ${COLORS.border}`, borderRadius: 12, padding: '10px 14px', opacity: m.isActive ? 1 : 0.6 }}>
                <div style={{ flex: '1 1 200px' }}>
                  <b style={{ color: COLORS.ink }}>{m.name}</b> {m.role === 'BUSINESS_MANAGER' && <span style={managerBadge}>Manager</span>}
                  <div style={{ fontSize: 12, color: '#4a4768' }}>{m.email}</div>
                </div>
                <div style={{ flex: '0 1 170px', fontSize: 12, color: '#4a4768' }}>
                  {m.leads} lead{m.leads === 1 ? '' : 's'} · {m.clients} client{m.clients === 1 ? '' : 's'}
                </div>
                <span style={{ fontSize: 12, color: m.isActive ? COLORS.mintText : '#888' }}>{m.isActive ? 'Active' : 'Deactivated'}</span>
                {editable && m.id !== currentUser.id && (
                  <>
                    <button type="button" style={linkBtn} onClick={() => act(m, 'reset')}>
                      Reset password
                    </button>
                    <button type="button" style={linkBtn} onClick={() => act(m, m.isActive ? 'deactivate' : 'activate')}>
                      {m.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </>
                )}
              </div>
            );
          })}
          {members.length === 0 && <p style={{ margin: 0, fontSize: 14, color: '#888' }}>No business development accounts yet.</p>}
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
const linkBtn: CSSProperties = { border: 'none', background: 'none', color: COLORS.primaryDark, cursor: 'pointer', fontSize: 13, padding: 0 };
const managerBadge: CSSProperties = { marginLeft: 6, borderRadius: 999, padding: '2px 8px', fontSize: 10, fontWeight: 700, background: COLORS.ink, color: '#fff' };
