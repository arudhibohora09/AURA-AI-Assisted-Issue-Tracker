import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { STATUS_LABELS } from '@/lib/statusFlow';
import { COLORS } from '@/lib/theme';
import { TYPE_COLORS, TYPE_LABELS, type WorkItemType } from '@/lib/taskTypes';
import { PriorityFlag, priorityEdge } from '@/components/PriorityFlag';
import AppShell from '@/components/AppShell';
import { useRowNav } from '@/hooks/useRowNav';
import StatusDot from '@/components/StatusDot';

type BugRow = {
  id: string;
  number: number;
  name: string;
  status: TaskStatus;
  priority: string;
  taskType: WorkItemType;
  riskLevel: string | null;
  createdAt: string;
  assignees: string[];
};

type Props = {
  currentUser: { name: string; role: string };
  project: { slug: string; name: string };
  bugs: BugRow[];
};

/** Bugs live outside sprint planning: sprints deliver the project, then defects are tracked here. */
export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const bugs = await prisma.task.findMany({
    where: { projectId: project.id, parentTaskId: null, taskType: { in: ['BUG_FIXES', 'CLIENT_CONCERN', 'ISSUE'] }, clientConcern: { is: null } },
    orderBy: { createdAt: 'desc' },
    include: { assignees: { include: { user: true } } },
  });

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name },
      bugs: bugs.map((t) => ({
        id: t.id,
        number: t.number,
        name: t.name,
        status: t.status,
        priority: t.priority,
        taskType: t.taskType,
        riskLevel: t.riskLevel,
        createdAt: t.createdAt.toISOString(),
        assignees: t.assignees.map((a) => a.user.name),
      })),
    },
  };
};

type Filter = 'open' | 'resolved' | 'all';

export default function ProjectBugs({ currentUser, project, bugs }: Props) {
  const [filter, setFilter] = useState<Filter>('open');
  const shown = bugs.filter((b) => (filter === 'all' ? true : filter === 'resolved' ? b.status === 'COMPLETED' : b.status !== 'COMPLETED'));
  const openCount = bugs.filter((b) => b.status !== 'COMPLETED').length;

  return (
    <AppShell currentUser={currentUser} project={project}>
      <Link href={`/projects/${project.slug}`} style={{ color: COLORS.primaryDark, fontSize: 13 }} title={`Back to ${project.name}`}>
        ← {project.name}
      </Link>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <h1 style={{ color: COLORS.ink, marginTop: 4 }}>Bugs</h1>
        <Link href={`/projects/${project.slug}/tasks/new`} style={primaryLinkStyle} title="Report a new bug">
          + New bug
        </Link>
      </div>
      <p style={{ color: '#888', fontSize: 13, marginTop: -8 }}>
        Defects and client concerns for {project.name}, tracked separately from sprint planning. {openCount} open.
      </p>

      <div style={{ display: 'flex', gap: 6, margin: '12px 0' }}>
        {(['open', 'resolved', 'all'] as Filter[]).map((f) => (
          <button key={f} style={{ ...chipStyle, ...(filter === f ? chipActiveStyle : {}) }} onClick={() => setFilter(f)} title={`Show ${f} bugs`}>
            {f[0].toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {shown.map((b) => (
          <BugRowItem key={b.id} b={b} slug={project.slug} />
        ))}
        {shown.length === 0 && <p style={{ color: '#aaa', fontSize: 13 }}>No {filter === 'all' ? '' : filter + ' '}bugs.</p>}
      </div>
    </AppShell>
  );
}

function BugRowItem({ b, slug }: { b: BugRow; slug: string }) {
  const nav = useRowNav(`/projects/${slug}/tasks/${b.id}`);
  return (
    <div {...nav} style={{ ...rowStyle, ...priorityEdge(b.priority) }} title={`Open bug #${b.number}`}>
      <PriorityFlag priority={b.priority} />
      <Link href={`/projects/${slug}/tasks/${b.id}`} style={{ flex: 1, minWidth: 0, color: COLORS.ink, fontWeight: 600, fontSize: 14, textDecoration: 'none' }}>
        <span style={{ ...tagStyle, background: TYPE_COLORS[b.taskType] }}>{TYPE_LABELS[b.taskType]}</span>{' '}
        <span style={{ color: '#aaa', fontWeight: 400 }}>#{b.number}</span> {b.name}
      </Link>
      {b.riskLevel && <span style={{ fontSize: 11, color: '#999' }}>{b.riskLevel}</span>}
      <span style={{ fontSize: 11, color: '#999', width: 60 }}>{b.priority}</span>
      <StatusDot status={b.status} />
      <span style={{ fontSize: 11, color: '#888', width: 110 }}>{STATUS_LABELS[b.status]}</span>
      <span style={{ fontSize: 11, color: '#aaa', width: 130 }}>{b.assignees.join(', ') || 'Unassigned'}</span>
    </div>
  );
}

const rowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', border: `1px solid ${COLORS.border}`, borderRadius: 6, background: '#fff' };
const tagStyle: CSSProperties = { fontSize: 10, fontWeight: 700, color: '#fff', padding: '2px 7px', borderRadius: 8, textTransform: 'uppercase', letterSpacing: 0.3, whiteSpace: 'nowrap' };
const chipStyle: CSSProperties = { padding: '5px 12px', borderRadius: 14, border: `1px solid ${COLORS.border}`, background: '#fff', color: '#555', cursor: 'pointer', fontSize: 12 };
const chipActiveStyle: CSSProperties = { background: COLORS.primary, borderColor: COLORS.primary, color: '#fff' };
const primaryLinkStyle: CSSProperties = { padding: '8px 14px', borderRadius: 6, background: COLORS.primary, color: '#fff', textDecoration: 'none', fontSize: 13 };
