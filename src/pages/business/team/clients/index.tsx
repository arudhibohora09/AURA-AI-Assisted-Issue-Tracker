import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { BUSINESS_TEAM_ROLES, canManageLeads, isBusinessManager } from '@/lib/leadTypes';
import { clientScope, projectScope } from '@/lib/businessAccess';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';

type ClientRow = { id: string; newConcerns: number; needsReply: boolean; companyName: string; contactName: string; email: string; projectName: string; ownerId: string | null; ownerName: string | null; planName: string | null; isActive: boolean };

type Props = {
  currentUser: { id: string; name: string; role: string };
  isManager: boolean;
  clients: ClientRow[];
  team: { id: string; name: string }[];
  projects: { id: string; name: string }[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (!canManageLeads(session.user.role)) return { redirect: { destination: '/business', permanent: false } };
  const manager = isBusinessManager(session.user.role);

  const [clients, team, projects] = await Promise.all([
    prisma.clientProfile.findMany({
      where: clientScope(session.user),
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { id: true, name: true, email: true, isActive: true } }, project: { select: { name: true } }, owner: { select: { name: true } }, subscription: { include: { plan: { select: { name: true } } } } },
    }),
    prisma.user.findMany({ where: { isActive: true, role: { in: [...BUSINESS_TEAM_ROLES] } }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.project.findMany({ where: await projectScope(session.user), orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ]);

  const userIds = clients.map((c) => c.userId);
  const [newByClient, lastMessages] = await Promise.all([
    prisma.clientConcern.groupBy({ by: ['clientUserId'], where: { clientUserId: { in: userIds }, status: 'NEW' }, _count: { _all: true } }),
    prisma.clientMessage.findMany({ where: { clientUserId: { in: userIds } }, orderBy: { createdAt: 'desc' }, distinct: ['clientUserId'], select: { clientUserId: true, senderId: true } }),
  ]);
  const newCount = new Map(newByClient.map((r) => [r.clientUserId, r._count._all]));
  const waiting = new Set(lastMessages.filter((m) => m.senderId === m.clientUserId).map((m) => m.clientUserId));

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      isManager: manager,
      clients: clients.map((c) => ({
        id: c.id,
        newConcerns: newCount.get(c.userId) ?? 0,
        needsReply: waiting.has(c.userId),
        companyName: c.companyName,
        contactName: c.user.name,
        email: c.user.email,
        projectName: c.project.name,
        ownerId: c.ownerId,
        ownerName: c.owner?.name ?? null,
        planName: c.subscription?.status === 'ACTIVE' ? c.subscription.plan.name : null,
        isActive: c.user.isActive,
      })),
      team: manager ? team : team.filter((u) => u.id === session.user.id),
      projects,
    },
  };
};

export default function TeamClients({ currentUser, isManager, clients, team, projects }: Props) {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [projectMode, setProjectMode] = useState<'existing' | 'new'>(projects.length ? 'existing' : 'new');
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const [newProjectName, setNewProjectName] = useState('');
  const [ownerId, setOwnerId] = useState(currentUser.id);
  const [emailLogin, setEmailLogin] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credentials, setCredentials] = useState<{ username: string; temporaryPassword: string; projectName: string; emailed: boolean } | null>(null);
  const [text, setText] = useState('');

  async function create(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/business/team/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, contactEmail: contactEmail || undefined, companyName, phone: phone || undefined, ...(projectMode === 'existing' ? { projectId } : { newProjectName }), emailLogin, ownerId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to create the client portal');
        return;
      }
      setCredentials(json);
      setShowForm(false);
      setName('');
      setEmail('');
      setContactEmail('');
      setCompanyName('');
      setPhone('');
      setNewProjectName('');
      await router.replace(router.asPath);
    } catch {
      setError('Network error');
    } finally {
      setCreating(false);
    }
  }

  async function reassign(clientId: string, newOwner: string) {
    setError(null);
    const res = await fetch(`/api/business/team/clients/${clientId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ownerId: newOwner }) });
    if (!res.ok) {
      setError((await res.json()).error || 'Failed to reassign the client');
      return;
    }
    await router.replace(router.asPath);
  }

  const t = text.trim().toLowerCase();
  const shown = clients.filter((c) => !t || `${c.companyName} ${c.contactName} ${c.email}`.toLowerCase().includes(t));

  return (
    <BusinessTeamShell currentUser={currentUser} wide>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ color: COLORS.ink, margin: 0, fontSize: 32 }}>Clients</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>{isManager ? 'Every client portal across the team.' : 'The client portals you look after.'}</p>
        </div>
        {!showForm && (
          <button type="button" style={primary} onClick={() => setShowForm(true)}>
            + New client portal
          </button>
        )}
      </div>

      {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 8, marginTop: 12 }}>{error}</p>}
      {credentials && (
        <div style={{ ...card, borderColor: COLORS.mint }}>
          <b style={{ color: COLORS.ink }}>Client portal created for {credentials.projectName}</b>
          <p style={{ margin: '6px 0', fontSize: 13 }}>
            Username: <b>{credentials.username}</b> · Temporary password: <b>{credentials.temporaryPassword}</b>
          </p>
          <p style={{ margin: 0, fontSize: 12, color: '#4a4768' }}>{credentials.emailed ? 'The login details were emailed to the client.' : 'Not emailed — share these details with the client yourself. This password is shown only once.'}</p>
        </div>
      )}

      {showForm && (
        <form onSubmit={create} style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 style={h2}>New client portal</h2>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ ...label, flex: '1 1 200px' }}>
              Contact name
              <input style={input} value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
            <label style={{ ...label, flex: '1 1 200px' }}>
              Company
              <input style={input} value={companyName} onChange={(e) => setCompanyName(e.target.value)} required />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ ...label, flex: '1 1 200px' }}>
              Login username
              <input style={input} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="client@company.com" required />
            </label>
            <label style={{ ...label, flex: '1 1 200px' }}>
              Contact email (if different)
              <input type="email" style={input} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
            </label>
            <label style={{ ...label, flex: '1 1 160px' }}>
              Phone (optional)
              <input style={input} value={phone} onChange={(e) => setPhone(e.target.value)} />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 14, fontSize: 13 }}>
            <label>
              <input type="radio" checked={projectMode === 'existing'} disabled={projects.length === 0} onChange={() => setProjectMode('existing')} /> Existing project
            </label>
            <label>
              <input type="radio" checked={projectMode === 'new'} onChange={() => setProjectMode('new')} /> New project
            </label>
          </div>
          {projectMode === 'existing' ? (
            <select style={input} value={projectId} onChange={(e) => setProjectId(e.target.value)} required>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : (
            <input style={input} value={newProjectName} onChange={(e) => setNewProjectName(e.target.value)} placeholder="New project name" required />
          )}
          {isManager && (
            <label style={{ ...label, maxWidth: 280 }}>
              Owner
              <select style={input} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                {team.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.id === currentUser.id ? ' (you)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label style={{ fontSize: 13 }}>
            <input type="checkbox" checked={emailLogin} onChange={(e) => setEmailLogin(e.target.checked)} /> Email the login details to the client
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" style={primary} disabled={creating}>
              {creating ? 'Creating…' : 'Create portal'}
            </button>
            <button type="button" style={ghost} onClick={() => setShowForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <section style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h2 style={h2}>
            {clients.length} client{clients.length === 1 ? '' : 's'}
          </h2>
          <input style={{ ...input, maxWidth: 260 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Search clients" />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
          {shown.map((c) => (
            <div key={c.id} style={{ ...row, opacity: c.isActive ? 1 : 0.6 }}>
              <div style={{ minWidth: 0 }}>
                <Link href={`/business/team/clients/${c.id}`} style={{ color: COLORS.ink, fontWeight: 700, textDecoration: 'none' }} title="Open this client's messages and concerns">
                  {c.companyName}
                </Link>
                {c.newConcerns > 0 && <span style={{ ...tag, background: '#FEE2E2', color: '#991B1B' }}>{c.newConcerns} new concern{c.newConcerns === 1 ? '' : 's'}</span>}
                {c.needsReply && <span style={{ ...tag, background: '#FEF3C7', color: '#92400E' }}>Needs reply</span>}
                <div style={{ fontSize: 12, color: '#4a4768' }}>
                  {c.contactName} · {c.email}
                </div>
              </div>
              <div style={{ fontSize: 13, minWidth: 0 }}>{c.projectName}</div>
              <div style={{ fontSize: 13, color: c.planName ? COLORS.ink : '#888' }}>{c.planName ?? 'No plan'}</div>
              <div style={{ fontSize: 13 }}>
                {isManager ? (
                  <select style={{ ...input, padding: '6px 8px' }} value={c.ownerId ?? ''} onChange={(e) => e.target.value && reassign(c.id, e.target.value)} title="Reassign this client">
                    {!c.ownerId && <option value="">Unassigned</option>}
                    {team.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span style={{ color: '#4a4768' }}>You</span>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <Link href={`/business/team/clients/${c.id}/messages`} style={{ ...actionLink, ...(c.needsReply ? actionHot : null) }} title="Open the conversation with this client">
                  Message
                </Link>
                <Link href={`/business/team/clients/${c.id}`} style={actionLink} title="Open concerns and messages">
                  Desk →
                </Link>
              </div>
            </div>
          ))}
          {shown.length === 0 && <p style={{ margin: 0, color: '#888', fontSize: 14 }}>{clients.length ? 'No clients match.' : 'No clients yet. Create a portal here or convert a lead.'}</p>}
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
const row: CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(220px, 2.2fr) minmax(140px, 1.4fr) minmax(100px, 1fr) minmax(150px, 1.2fr) auto', alignItems: 'center', gap: 20, border: `1px solid ${COLORS.border}`, borderRadius: 12, padding: '14px 18px' };
const actionLink: CSSProperties = { padding: '6px 14px', borderRadius: 999, border: `1px solid ${COLORS.border}`, color: COLORS.primary, fontWeight: 700, fontSize: 13, textDecoration: 'none', whiteSpace: 'nowrap' };
const actionHot: CSSProperties = { background: COLORS.primary, borderColor: COLORS.primary, color: '#fff' };
const tag: CSSProperties = { marginLeft: 8, padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700 };
