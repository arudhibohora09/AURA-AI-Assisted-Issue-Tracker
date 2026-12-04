import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { leadScope, projectScope } from '@/lib/businessAccess';
import { canManageLeads, LEAD_COLORS, LEAD_LABELS, LEAD_STATUSES, type LeadStatusKey } from '@/lib/leadTypes';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';
import { useFormatDate } from '@/hooks/useCalendarMode';

type LeadRow = {
  id: string;
  name: string;
  email: string;
  company: string | null;
  topic: string | null;
  projectId: string | null;
  projectName: string | null;
  status: LeadStatusKey;
  ownerName: string | null;
  lastActivity: string;
  awaitingReply: boolean;
};

type Props = {
  currentUser: { id: string; name: string; role: string };
  leads: LeadRow[];
  projects: { id: string; name: string }[];
  initialProjectId: string;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (!canManageLeads(session.user.role)) return { redirect: { destination: '/business', permanent: false } };

  const leads = await prisma.lead.findMany({
    where: await leadScope(session.user),
    orderBy: { updatedAt: 'desc' },
    include: { project: { select: { name: true } }, owner: { select: { name: true } }, messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { inbound: true, createdAt: true } } },
  });

  const projectRows = await prisma.project.findMany({ where: await projectScope(session.user), orderBy: { name: 'asc' }, select: { id: true, name: true, slug: true } });
  const wanted = typeof context.query.project === 'string' ? projectRows.find((p) => p.slug === context.query.project) : undefined;

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      projects: projectRows.map((p) => ({ id: p.id, name: p.name })),
      initialProjectId: wanted?.id ?? '',
      leads: leads.map((l) => ({
        id: l.id,
        name: l.name,
        email: l.email,
        company: l.company,
        topic: l.topic,
        projectId: l.projectId,
        projectName: l.project?.name ?? null,
        status: l.status,
        ownerName: l.owner?.name ?? null,
        lastActivity: (l.messages[0]?.createdAt ?? l.createdAt).toISOString(),
        // The newest message is from the lead and nobody has answered yet.
        awaitingReply: l.messages[0]?.inbound ?? false,
      })),
    },
  };
};

type Filter = 'ALL' | 'MINE' | LeadStatusKey;

export default function Leads({ currentUser, leads, projects, initialProjectId }: Props) {
  const fmt = useFormatDate();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [text, setText] = useState('');
  const [projectId, setProjectId] = useState(initialProjectId);

  const mine = leads.filter((l) => l.ownerName === currentUser.name).length;
  const t = text.trim().toLowerCase();
  const shown = leads.filter(
    (l) =>
      (!projectId || l.projectId === projectId) &&
      (filter === 'ALL' || (filter === 'MINE' ? l.ownerName === currentUser.name : l.status === filter)) &&
      (!t || `${l.name} ${l.email} ${l.company ?? ''}`.toLowerCase().includes(t))
  );
  const count = (s: LeadStatusKey) => leads.filter((l) => l.status === s).length;

  return (
    <BusinessTeamShell currentUser={currentUser}>
      <h1 style={{ color: COLORS.ink, margin: 0, fontSize: 36 }}>Leads</h1>
      <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>
        New-client enquiries from the website contact form · {leads.length} total · {count('NEW')} new
      </p>

      <div style={barStyle}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" style={pill(filter === 'ALL')} onClick={() => setFilter('ALL')}>All {leads.length}</button>
          <button type="button" style={pill(filter === 'MINE')} onClick={() => setFilter('MINE')}>Mine {mine}</button>
          {LEAD_STATUSES.map((s) => (
            <button key={s} type="button" style={pill(filter === s)} onClick={() => setFilter(s)}>
              {LEAD_LABELS[s]} {count(s)}
            </button>
          ))}
        </div>
        <select style={projectSelect} value={projectId} onChange={(e) => setProjectId(e.target.value)} title="Filter by project">
          <option value="">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <input style={searchStyle} value={text} onChange={(e) => setText(e.target.value)} placeholder="Search name, email or company" />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 }}>
        {shown.map((l) => (
          <Link key={l.id} href={`/business/team/leads/${l.id}`} style={rowStyle} title={`Open ${l.name}`}>
            <div style={{ flex: '1 1 240px', minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: COLORS.ink }}>
                {l.name}
                {l.awaitingReply && <span style={awaitingStyle}>Awaiting reply</span>}
              </div>
              <div style={{ fontSize: 12, color: '#4a4768' }}>
                {l.company ? `${l.company} · ` : ''}
                {l.email}
              </div>
            </div>
            <div style={{ flex: '0 1 160px', fontSize: 12, color: '#4a4768' }}>{l.projectName ?? 'aura website'}</div>
            <div style={{ flex: '0 1 140px', fontSize: 12, color: '#4a4768' }}>{l.ownerName ? `Owner: ${l.ownerName}` : 'Unassigned'}</div>
            <div style={{ flex: '0 1 110px', fontSize: 12, color: '#4a4768' }}>{fmt(l.lastActivity)}</div>
            <span style={{ ...statusChip, background: `${LEAD_COLORS[l.status]}1A`, color: LEAD_COLORS[l.status], borderColor: `${LEAD_COLORS[l.status]}55` }}>{LEAD_LABELS[l.status]}</span>
          </Link>
        ))}
        {shown.length === 0 && (
          <p style={{ color: '#888', fontSize: 14 }}>{leads.length === 0 ? 'No leads yet. Enquiries from the contact form will appear here.' : 'No leads match.'}</p>
        )}
      </div>
    </BusinessTeamShell>
  );
}

function pill(on: boolean): CSSProperties {
  return { padding: '7px 14px', borderRadius: 999, border: `1px solid ${on ? COLORS.primary : COLORS.border}`, background: on ? COLORS.primary : '#fff', color: on ? '#fff' : COLORS.ink, fontSize: 12, fontWeight: 600, cursor: 'pointer', font: 'inherit' };
}

const barStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 18, padding: 10, background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16 };
const projectSelect: CSSProperties = { marginLeft: 'auto', padding: '8px 14px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', font: 'inherit', fontSize: 12 };
const searchStyle: CSSProperties = { flex: '1 1 220px', maxWidth: 320, padding: '9px 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: COLORS.cream, font: 'inherit', fontSize: 13 };
const rowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: '14px 18px', textDecoration: 'none', color: 'inherit' };
const statusChip: CSSProperties = { borderRadius: 999, padding: '4px 12px', fontSize: 11, fontWeight: 700, border: '1px solid' };
const awaitingStyle: CSSProperties = { marginLeft: 8, borderRadius: 999, padding: '2px 8px', fontSize: 10, fontWeight: 700, background: COLORS.ink, color: '#fff' };
