import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';

type ProjectRow = {
  id: string;
  name: string;
  slug: string;
  clientName: string;
  taskCount: number;
  doneCount: number;
  sprint: { name: string; status: 'PLANNED' | 'ACTIVE' | 'COMPLETED' } | null;
};

type Props = {
  currentUser: { name: string; role: string };
  projects: ProjectRow[];
  searchQuery: string;
  clientCount: number;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const q = typeof context.query.q === 'string' ? context.query.q.trim() : '';

  const projects = await prisma.project.findMany({
    where: q
      ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { clientName: { contains: q, mode: 'insensitive' } }] }
      : undefined,
    orderBy: { name: 'asc' },
    include: {
      _count: { select: { tasks: { where: { parentTaskId: null } } } },
      sprints: { where: { status: { in: ['ACTIVE', 'PLANNED'] } }, orderBy: { startDate: 'asc' }, select: { name: true, status: true } },
    },
  });
  const done = await prisma.task.groupBy({
    by: ['projectId'],
    where: { status: 'COMPLETED', parentTaskId: null },
    _count: true,
  });
  const doneByProject = new Map(done.map((d) => [d.projectId, d._count]));

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      searchQuery: q,
      clientCount: new Set(projects.map((p) => p.clientName)).size,
      projects: projects.map((p) => {
        const sprint = p.sprints.find((s) => s.status === 'ACTIVE') ?? p.sprints[0] ?? null;
        return {
          id: p.id,
          name: p.name,
          slug: p.slug,
          clientName: p.clientName,
          taskCount: p._count.tasks,
          doneCount: doneByProject.get(p.id) ?? 0,
          sprint: sprint ? { name: sprint.name, status: sprint.status } : null,
        };
      }),
    },
  };
};

const BADGES = [
  { bg: COLORS.mint, fg: COLORS.ink },
  { bg: COLORS.primary, fg: '#fff' },
  { bg: COLORS.ink, fg: COLORS.mint },
  { bg: '#F5B342', fg: COLORS.ink },
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function Ring({ pct }: { pct: number }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <svg width={44} height={44} viewBox="0 0 44 44" aria-label={`${pct}% done`}>
      <circle cx={22} cy={22} r={r} fill="none" stroke={COLORS.border} strokeWidth={4} />
      <circle cx={22} cy={22} r={r} fill="none" stroke={COLORS.mint} strokeWidth={4} strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 22 22)" />
      <text x={22} y={26} textAnchor="middle" fontSize={11} fontWeight={700} fill={COLORS.ink}>
        {pct}%
      </text>
    </svg>
  );
}

type Filter = 'all' | 'with' | 'none';

export default function Projects({ currentUser, projects, searchQuery, clientCount }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const [text, setText] = useState('');
  const [view, setView] = useState<'grid' | 'list'>('grid');

  const withTickets = projects.filter((p) => p.taskCount > 0).length;
  const totalTickets = projects.reduce((n, p) => n + p.taskCount, 0);
  const t = text.trim().toLowerCase();
  const shown = projects.filter(
    (p) => (filter === 'all' || (filter === 'with' ? p.taskCount > 0 : p.taskCount === 0)) && (!t || p.name.toLowerCase().includes(t) || p.clientName.toLowerCase().includes(t))
  );

  return (
    <AppShell currentUser={currentUser}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ color: COLORS.ink, margin: 0, fontSize: 36 }}>Projects</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>
            {projects.length} {projects.length === 1 ? 'project' : 'projects'} · {totalTickets} {totalTickets === 1 ? 'ticket' : 'tickets'} · {clientCount} {clientCount === 1 ? 'client' : 'clients'}
          </p>
        </div>
        <Link href="/projects/new" style={addButtonStyle} title="Create a new project">
          + Add Project
        </Link>
      </div>
      {searchQuery && (
        <p style={{ color: '#666', fontSize: 13 }}>
          Showing projects matching “{searchQuery}” — <Link href="/projects" title="Clear the search">clear</Link>
        </p>
      )}

      <div style={barStyle}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" style={pill(filter === 'all')} onClick={() => setFilter('all')}>All {projects.length}</button>
          <button type="button" style={pill(filter === 'none')} onClick={() => setFilter('none')}>No tickets {projects.length - withTickets}</button>
        </div>
        <div style={{ display: 'flex', gap: 4, marginLeft: 'auto' }}>
          <button type="button" style={pill(view === 'grid')} onClick={() => setView('grid')}>Grid</button>
          <button type="button" style={pill(view === 'list')} onClick={() => setView('list')}>List</button>
        </div>
      </div>

      <div style={{ display: 'grid', gap: 14, gridTemplateColumns: view === 'grid' ? 'repeat(auto-fill, minmax(240px, 1fr))' : '1fr', marginTop: 16 }}>
        {shown.map((p, i) => {
          const pct = p.taskCount ? Math.round((p.doneCount / p.taskCount) * 100) : 0;
          const badge = BADGES[i % BADGES.length];
          if (view === 'list') {
            return (
              <div key={p.id} style={{ position: 'relative', display: 'flex' }}>
                <Link href={`/projects/${p.slug}`} style={{ ...listRowStyle, paddingRight: currentUser.role === 'ADMIN' ? 104 : 18 }} title={`View ${p.name}`}>
                  <div style={{ ...badgeStyle, background: badge.bg, color: badge.fg, flexShrink: 0 }}>{initials(p.name)}</div>
                  <div style={{ flex: '2 1 200px', minWidth: 0 }}>
                    <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: 16, color: COLORS.ink }}>{p.name}</div>
                    <div style={{ color: '#4a4768', fontSize: 13, marginTop: 2 }}>{p.clientName}</div>
                  </div>
                  <span style={{ ...sprintChip(p.sprint?.status ?? null), flex: '0 0 auto' }}>
                    {p.sprint ? `${p.sprint.name} · ${p.sprint.status === 'ACTIVE' ? 'active' : 'planned'}` : p.taskCount === 0 ? 'No sprints yet' : 'Between sprints'}
                  </span>
                  <div style={{ flex: '1 1 140px', minWidth: 120 }} aria-label={`${pct}% done`}>
                    <div style={{ height: 6, borderRadius: 3, background: COLORS.border, overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: COLORS.mint }} />
                    </div>
                    <div style={{ fontSize: 11, color: '#4a4768', marginTop: 4 }}>{pct}% done</div>
                  </div>
                  <span style={{ fontSize: 13, flex: '0 0 170px', whiteSpace: 'nowrap' }}>
                    <b>{p.taskCount}</b> ticket{p.taskCount === 1 ? '' : 's'} · {p.taskCount ? `${p.doneCount} done` : 'none yet'}
                  </span>
                  <span style={arrowStyle}>→</span>
                </Link>
                {currentUser.role === 'ADMIN' && (
                  <Link href={`/projects/${p.slug}/edit`} style={{ ...editIconStyle, right: 64, top: '50%', transform: 'translateY(-50%)' }} title={`Edit ${p.name}`} aria-label={`Edit ${p.name}`}>✎</Link>
                )}
              </div>
            );
          }
          return (
            <div key={p.id} style={{ position: 'relative', display: 'flex' }}>
            <Link href={`/projects/${p.slug}`} style={{ ...cardStyle, flex: 1 }} title={`View ${p.name}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ ...badgeStyle, background: badge.bg, color: badge.fg }}>{initials(p.name)}</div>
                <Ring pct={pct} />
              </div>
              <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: 17, marginTop: 12, color: COLORS.ink }}>{p.name}</div>
              <div style={{ color: '#4a4768', fontSize: 13, marginTop: 4 }}>{p.clientName}</div>
              <div style={{ marginTop: 14 }}>
                <span style={sprintChip(p.sprint?.status ?? null)}>
                  {p.sprint ? `${p.sprint.name} · ${p.sprint.status === 'ACTIVE' ? 'active' : 'planned'}` : p.taskCount === 0 ? 'No sprints yet' : 'Between sprints'}
                </span>
              </div>
              <div style={cardFootStyle}>
                <span style={{ fontSize: 13 }}>
                  <b>{p.taskCount}</b> ticket{p.taskCount === 1 ? '' : 's'} · {p.taskCount ? `${p.doneCount} done` : 'none yet'}
                </span>
                <span style={arrowStyle}>→</span>
              </div>
            </Link>
            {currentUser.role === 'ADMIN' && (
              <Link href={`/projects/${p.slug}/edit`} style={editIconStyle} title={`Edit ${p.name}`} aria-label={`Edit ${p.name}`}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </Link>
            )}
            </div>
          );
        })}
        {shown.length === 0 && (
          <p style={{ color: '#888', fontSize: 14 }}>{searchQuery || text ? 'No projects match.' : 'No projects yet.'}</p>
        )}
      </div>
    </AppShell>
  );
}

const listRowStyle: CSSProperties = {
  flex: 1,
  display: 'flex',
  alignItems: 'center',
  gap: 16,
  flexWrap: 'wrap',
  padding: '14px 18px',
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 14,
  textDecoration: 'none',
  color: 'inherit',
};

function pill(on: boolean): CSSProperties {
  return {
    padding: '7px 14px',
    borderRadius: 999,
    border: `1px solid ${on ? COLORS.primary : COLORS.border}`,
    background: on ? COLORS.primary : '#fff',
    color: on ? '#fff' : COLORS.ink,
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    font: 'inherit',
  };
}

function sprintChip(status: 'PLANNED' | 'ACTIVE' | 'COMPLETED' | null): CSSProperties {
  const active = status === 'ACTIVE';
  const planned = status === 'PLANNED';
  return {
    display: 'inline-block',
    borderRadius: 999,
    padding: '4px 10px',
    fontSize: 11,
    fontWeight: 700,
    background: active ? COLORS.primary : planned ? '#ece9ff' : '#efeef6',
    color: active ? '#fff' : planned ? COLORS.primary : '#4a4768',
  };
}

const barStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  flexWrap: 'wrap',
  marginTop: 18,
  padding: 10,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 16,
};

const filterInputStyle: CSSProperties = {
  flex: '1 1 220px',
  maxWidth: 340,
  padding: '9px 16px',
  borderRadius: 999,
  border: `1px solid ${COLORS.border}`,
  background: COLORS.cream,
  font: 'inherit',
  fontSize: 13,
};

const cardStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  padding: 18,
  borderRadius: 20,
  border: `1px solid ${COLORS.border}`,
  background: '#fff',
  color: 'inherit',
  textDecoration: 'none',
  boxShadow: '0 6px 16px rgba(21,19,43,0.04)',
};

const badgeStyle: CSSProperties = {
  width: 40,
  height: 40,
  borderRadius: 12,
  display: 'grid',
  placeItems: 'center',
  fontFamily: 'var(--font-heading)',
  fontWeight: 700,
  fontSize: 14,
};

const cardFootStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginTop: 16,
  paddingTop: 14,
  borderTop: `1px solid ${COLORS.border}`,
};

const editIconStyle: CSSProperties = {
  position: 'absolute',
  top: 22,
  right: 74,
  width: 24,
  height: 24,
  borderRadius: 8,
  display: 'grid',
  placeItems: 'center',
  color: '#6c68a0',
  background: '#f4f3fb',
  textDecoration: 'none',
};

const arrowStyle: CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: '50%',
  background: COLORS.primary,
  color: '#fff',
  display: 'grid',
  placeItems: 'center',
  fontSize: 15,
};

const addButtonStyle: CSSProperties = {
  padding: '12px 22px',
  borderRadius: 999,
  background: COLORS.primary,
  color: '#fff',
  textDecoration: 'none',
  fontSize: 14,
  fontWeight: 700,
  boxShadow: '0 10px 24px rgba(91,75,255,0.35)',
};
