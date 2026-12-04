import type { GetServerSideProps } from 'next';
import { DateTime } from '@/hooks/useCalendarMode';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { canAccessLead, projectScope } from '@/lib/businessAccess';
import { BUSINESS_TEAM_ROLES, isBusinessManager, canManageLeads, LEAD_COLORS, LEAD_LABELS, LEAD_STATUSES, type LeadStatusKey } from '@/lib/leadTypes';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';

type Msg = { id: string; inbound: boolean; subject: string | null; body: string; senderName: string | null; emailed: boolean; createdAt: string };

type Props = {
  currentUser: { id: string; name: string; role: string };
  lead: {
    id: string;
    name: string;
    email: string;
    company: string | null;
    teamSize: string | null;
    topic: string | null;
    projectName: string | null;
    projectId: string | null;
    status: LeadStatusKey;
    ownerId: string | null;
    notes: string | null;
    converted: boolean;
    createdAt: string;
  };
  messages: Msg[];
  team: { id: string; name: string }[];
  isManager: boolean;
  projects: { id: string; name: string }[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (!canManageLeads(session.user.role)) return { redirect: { destination: '/business', permanent: false } };

  const id = context.params?.id;
  if (typeof id !== 'string') return { notFound: true };

  const lead = await prisma.lead.findUnique({ where: { id }, include: { project: { select: { name: true } }, messages: { orderBy: { createdAt: 'asc' }, include: { sender: { select: { name: true } } } } } });
  if (!lead || !(await canAccessLead(session.user, lead))) return { notFound: true };

  const [team, projects] = await Promise.all([
    prisma.user.findMany({
      where: { isActive: true, role: { in: [...BUSINESS_TEAM_ROLES] }, ...(isBusinessManager(session.user.role) ? {} : { id: session.user.id }) },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
    prisma.project.findMany({ where: await projectScope(session.user), orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ]);

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      lead: {
        id: lead.id,
        name: lead.name,
        email: lead.email,
        company: lead.company,
        teamSize: lead.teamSize,
        topic: lead.topic,
        projectName: lead.project?.name ?? null,
        projectId: lead.projectId,
        status: lead.status,
        ownerId: lead.ownerId,
        notes: lead.notes,
        converted: Boolean(lead.clientProfileId),
        createdAt: lead.createdAt.toISOString(),
      },
      messages: lead.messages.map((m) => ({ id: m.id, inbound: m.inbound, subject: m.subject, body: m.body, senderName: m.sender?.name ?? null, emailed: m.emailed, createdAt: m.createdAt.toISOString() })),
      team,
      isManager: isBusinessManager(session.user.role),
      projects,
    },
  };
};

export default function LeadDetail({ currentUser, lead: initial, messages: initialMessages, team, isManager, projects }: Props) {
  const [lead, setLead] = useState(initial);
  const [messages, setMessages] = useState(initialMessages);
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [showConvert, setShowConvert] = useState(false);
  const [projectMode, setProjectMode] = useState<'existing' | 'new'>(projects.length ? 'existing' : 'new');
  const [projectId, setProjectId] = useState(projects.find((p) => p.id === initial.projectId)?.id ?? projects[0]?.id ?? '');
  const [newProjectName, setNewProjectName] = useState(initial.company ? `${initial.company} project` : '');
  const [cName, setCName] = useState(initial.name);
  const [cLogin, setCLogin] = useState(initial.email);
  const [cCompany, setCCompany] = useState(initial.company ?? '');
  const [cPhone, setCPhone] = useState('');
  const [emailLogin, setEmailLogin] = useState(true);
  const [converting, setConverting] = useState(false);
  const [credentials, setCredentials] = useState<{ username: string; temporaryPassword: string; projectName: string; emailed: boolean } | null>(null);

  async function patch(data: Record<string, unknown>) {
    setError(null);
    const res = await fetch(`/api/leads/${lead.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Failed to save');
      return false;
    }
    setLead((l) => ({ ...l, status: json.status, ownerId: json.ownerId, notes: json.notes }));
    return true;
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(`/api/leads/${lead.id}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject, body }) });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to send');
        return;
      }
      setMessages((m) => [...m, json.message]);
      if (lead.status === 'NEW') setLead((l) => ({ ...l, status: 'CONTACTED' }));
      if (!lead.ownerId) setLead((l) => ({ ...l, ownerId: currentUser.id }));
      setInfo(json.message.emailed ? `Email sent to ${lead.email}.` : 'Saved to the conversation, but not emailed: no mail server (SMTP) is configured.');
      setBody('');
      setSubject('');
    } catch {
      setError('Network error');
    } finally {
      setSending(false);
    }
  }

  async function convert(e: FormEvent) {
    e.preventDefault();
    setConverting(true);
    setError(null);
    try {
      const res = await fetch(`/api/leads/${lead.id}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(projectMode === 'existing' ? { projectId } : { newProjectName }),
          name: cName,
          email: cLogin,
          companyName: cCompany,
          phone: cPhone || undefined,
          emailLogin,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to create the client portal');
        return;
      }
      setCredentials(json);
      setLead((l) => ({ ...l, status: 'WON', converted: true }));
      setShowConvert(false);
    } catch {
      setError('Network error');
    } finally {
      setConverting(false);
    }
  }

  const color = LEAD_COLORS[lead.status];

  return (
    <BusinessTeamShell currentUser={currentUser}>
      <Link href="/business/team/leads" style={{ color: COLORS.primaryDark, fontSize: 13 }} title="Back to all leads">
        ← Leads
      </Link>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
        <h1 style={{ color: COLORS.ink, margin: 0 }}>{lead.name}</h1>
        <span style={{ ...chip, color, background: `${color}1A`, borderColor: `${color}55` }}>{LEAD_LABELS[lead.status]}</span>
      </div>
      <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>
        {lead.company ? `${lead.company} · ` : ''}
        <a href={`mailto:${lead.email}`} style={{ color: COLORS.primaryDark }}>{lead.email}</a>
        {lead.teamSize ? ` · ${lead.teamSize}` : ''}
        {lead.topic ? ` · ${lead.topic}` : ''}
        {` · via ${lead.projectName ?? 'aura website'}`}
      </p>

      {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 8 }}>{error}</p>}
      {info && <p style={{ color: COLORS.mintText, background: COLORS.mintTint, padding: '8px 12px', borderRadius: 8 }}>{info}</p>}

      {credentials && (
        <div style={{ ...card, borderColor: COLORS.mint, marginTop: 14 }}>
          <b style={{ color: COLORS.ink }}>Client portal created for {credentials.projectName}</b>
          <p style={{ margin: '6px 0', fontSize: 13 }}>
            Username: <b>{credentials.username}</b> · Temporary password: <b>{credentials.temporaryPassword}</b>
          </p>
          <p style={{ margin: 0, fontSize: 12, color: '#4a4768' }}>
            {credentials.emailed ? `The login details were emailed to ${lead.email}.` : 'Not emailed — share these details with the client yourself. This password is shown only once.'}
          </p>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 18, marginTop: 18, alignItems: 'start' }}>
        <section style={{ ...card, gridColumn: 'span 2' }}>
          <h2 style={h2}>Conversation</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {messages.map((m) => (
              <div key={m.id} style={{ ...bubble, alignSelf: m.inbound ? 'flex-start' : 'flex-end', background: m.inbound ? COLORS.cream : COLORS.primary, color: m.inbound ? COLORS.ink : '#fff' }}>
                <div style={{ fontSize: 11, opacity: 0.8, marginBottom: 4 }}>
                  {m.inbound ? lead.name : m.senderName ?? 'Team'} · <DateTime value={m.createdAt} />
                  {!m.inbound && (m.emailed ? ' · emailed' : ' · logged only')}
                </div>
                {m.subject && <div style={{ fontWeight: 700, fontSize: 13 }}>{m.subject}</div>}
                <div style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{m.body}</div>
              </div>
            ))}
          </div>

          <form onSubmit={send} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
            <input style={input} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject (optional)" />
            <textarea style={{ ...input, minHeight: 110 }} value={body} onChange={(e) => setBody(e.target.value)} placeholder={`Write to ${lead.name}…`} required />
            <div>
              <button type="submit" style={primary} disabled={sending} title="Email this reply to the lead">
                {sending ? 'Sending…' : 'Send reply'}
              </button>
            </div>
          </form>
        </section>

        <aside style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <section style={card}>
            <h2 style={h2}>Lead details</h2>
            <label style={label}>
              Status
              <select style={input} value={lead.status} onChange={(e) => patch({ status: e.target.value })}>
                {LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {LEAD_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ ...label, marginTop: 10 }}>
              {isManager ? 'Owner' : 'Owner (claim it or release it)'}
              <select style={input} value={lead.ownerId ?? ''} onChange={(e) => patch({ ownerId: e.target.value || null })}>
                <option value="">Unassigned</option>
                {team.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ ...label, marginTop: 10 }}>
              Notes
              <textarea style={{ ...input, minHeight: 90 }} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes.trim() !== (lead.notes ?? '') && patch({ notes })} placeholder="Internal notes — never shown to the lead" />
            </label>
          </section>

          <section style={card}>
            <h2 style={h2}>Client portal</h2>
            {lead.converted ? (
              <p style={{ margin: 0, fontSize: 13, color: '#4a4768' }}>This lead already has a client portal account.</p>
            ) : !showConvert ? (
              <>
                <p style={{ margin: '0 0 10px', fontSize: 13, color: '#4a4768' }}>Won them over? Create their login and put them on a project so they can raise concerns and chat with the team.</p>
                <button type="button" style={primary} onClick={() => setShowConvert(true)}>
                  Create client portal
                </button>
              </>
            ) : (
              <form onSubmit={convert} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label style={label}>
                  Contact name
                  <input style={input} value={cName} onChange={(e) => setCName(e.target.value)} required />
                </label>
                <label style={label}>
                  Login username (email)
                  <input style={input} value={cLogin} onChange={(e) => setCLogin(e.target.value)} required />
                </label>
                <label style={label}>
                  Company
                  <input style={input} value={cCompany} onChange={(e) => setCCompany(e.target.value)} required />
                </label>
                <label style={label}>
                  Phone (optional)
                  <input style={input} value={cPhone} onChange={(e) => setCPhone(e.target.value)} />
                </label>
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
                <label style={{ fontSize: 13 }}>
                  <input type="checkbox" checked={emailLogin} onChange={(e) => setEmailLogin(e.target.checked)} /> Email the login details to {lead.email}
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="submit" style={primary} disabled={converting}>
                    {converting ? 'Creating…' : 'Create portal'}
                  </button>
                  <button type="button" style={ghost} onClick={() => setShowConvert(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </section>
        </aside>
      </div>
    </BusinessTeamShell>
  );
}

const card: CSSProperties = { background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 18 };
const h2: CSSProperties = { fontSize: 15, color: COLORS.ink, margin: '0 0 12px' };
const label: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#444' };
const input: CSSProperties = { padding: '9px 12px', borderRadius: 10, border: `1px solid ${COLORS.border}`, font: 'inherit', background: '#fff', width: '100%', boxSizing: 'border-box' };
const primary: CSSProperties = { padding: '9px 18px', borderRadius: 999, border: 'none', background: COLORS.primary, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' };
const ghost: CSSProperties = { padding: '9px 18px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', color: COLORS.ink, fontWeight: 600, fontSize: 13, cursor: 'pointer' };
const chip: CSSProperties = { borderRadius: 999, padding: '4px 12px', fontSize: 12, fontWeight: 700, border: '1px solid' };
const bubble: CSSProperties = { maxWidth: '85%', borderRadius: 14, padding: '10px 14px' };
