import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { canManageLeads } from '@/lib/leadTypes';
import { clientScope, leadScope, projectScope } from '@/lib/businessAccess';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';

type ProjectCard = { id: string; slug: string; name: string; clientName: string; connected: boolean; newLeads: number; leads: number; clients: number };

type Props = {
  currentUser: { name: string; role: string };
  projects: ProjectCard[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (!canManageLeads(session.user.role)) return { redirect: { destination: '/business', permanent: false } };

  const projects = await prisma.project.findMany({
    where: await projectScope(session.user),
    orderBy: { name: 'asc' },
    select: {
      id: true,
      slug: true,
      name: true,
      clientName: true,
      leadKey: true,
      leads: { where: await leadScope(session.user), select: { status: true } },
      clientProfiles: { where: clientScope(session.user), select: { id: true } },
    },
  });

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      projects: projects.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        clientName: p.clientName,
        connected: Boolean(p.leadKey),
        newLeads: p.leads.filter((l) => l.status === 'NEW').length,
        leads: p.leads.length,
        clients: p.clientProfiles.length,
      })),
    },
  };
};

export default function TeamProjects({ currentUser, projects }: Props) {
  const [text, setText] = useState('');
  const t = text.trim().toLowerCase();
  const shown = projects.filter((p) => !t || `${p.name} ${p.clientName}`.toLowerCase().includes(t));

  return (
    <BusinessTeamShell currentUser={currentUser}>
      <h1 style={{ color: COLORS.ink, margin: 0, fontSize: 32 }}>Projects</h1>
      <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>Pick a project to see its website enquiries, clients and meetings, and to connect its contact form.</p>

      <input style={{ ...search, marginTop: 16 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Search projects" />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14, marginTop: 16 }}>
        {shown.map((p) => (
          <Link key={p.id} href={`/business/team/projects/${p.slug}`} style={card} title={`Open ${p.name}`}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
              <b style={{ color: COLORS.ink, fontSize: 16 }}>{p.name}</b>
              <span style={{ ...chip, background: p.connected ? COLORS.mintTint : '#f2f1ed', color: p.connected ? COLORS.mintText : '#666' }}>{p.connected ? 'Website connected' : 'Not connected'}</span>
            </div>
            <div style={{ fontSize: 13, color: '#4a4768', marginTop: 4 }}>{p.clientName}</div>
            <div style={{ display: 'flex', gap: 16, marginTop: 14, fontSize: 13 }}>
              <span>
                <b>{p.leads}</b> lead{p.leads === 1 ? '' : 's'}
                {p.newLeads > 0 && <span style={newBadge}>{p.newLeads} new</span>}
              </span>
              <span>
                <b>{p.clients}</b> client{p.clients === 1 ? '' : 's'}
              </span>
            </div>
          </Link>
        ))}
        {shown.length === 0 && <p style={{ color: '#888', fontSize: 14 }}>{projects.length ? 'No projects match.' : 'No projects yet.'}</p>}
      </div>
    </BusinessTeamShell>
  );
}

const search: CSSProperties = { width: '100%', maxWidth: 320, padding: '9px 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', font: 'inherit', fontSize: 13, boxSizing: 'border-box' };
const card: CSSProperties = { display: 'block', background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 18, textDecoration: 'none', color: 'inherit' };
const chip: CSSProperties = { borderRadius: 999, padding: '2px 9px', fontSize: 10, fontWeight: 700, whiteSpace: 'nowrap' };
const newBadge: CSSProperties = { marginLeft: 6, borderRadius: 999, padding: '1px 8px', fontSize: 10, fontWeight: 700, background: COLORS.ink, color: '#fff' };
