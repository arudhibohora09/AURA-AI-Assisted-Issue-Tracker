import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import type { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import { clientIssueOptions, clientIssueState, type ClientIssueState } from '@/lib/clientIssueStatus';
import { taskKey } from '@/lib/devKeys';
import AppShell from '@/components/AppShell';
import { useFormatDate } from '@/hooks/useCalendarMode';

type Issue = {
  taskId: string;
  key: string;
  name: string;
  status: TaskStatus;
  priority: string;
  forwardedBy: string | null;
  forwardedAt: string;
  assignees: string[];
};

type Props = {
  currentUser: { name: string; role: string };
  project: { slug: string; name: string; stages: string[] };
  issues: Issue[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;
  if (session.user.role === 'CLIENT') return { redirect: { destination: '/business', permanent: false } };

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };
  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  // Issues the business development team forwarded. The client behind them is deliberately not loaded.
  const concerns = await prisma.clientConcern.findMany({
    where: { projectId: project.id, taskId: { not: null } },
    orderBy: { forwardedAt: 'desc' },
    include: { forwardedBy: { select: { name: true } }, task: { include: { assignees: { include: { user: { select: { name: true } } } } } } },
  });

  // Tickets filed directly with the Client Concern type have no portal record behind them, but are still client issues.
  const typedTickets = await prisma.task.findMany({
    where: { projectId: project.id, taskType: 'CLIENT_CONCERN', parentTaskId: null, clientConcern: null },
    orderBy: { createdAt: 'desc' },
    include: { assignees: { include: { user: { select: { name: true } } } } },
  });

  const issues = [
      ...concerns
        .filter((c) => c.task)
        .map((c) => ({
          taskId: c.task!.id,
          key: taskKey(project.keyPrefix, c.task!.number),
          name: c.task!.name,
          status: c.task!.status,
          priority: c.task!.priority,
          forwardedBy: c.forwardedBy?.name ?? null,
          forwardedAt: (c.forwardedAt ?? c.createdAt).toISOString(),
          assignees: c.task!.assignees.map((a) => a.user.name),
        })),
      ...typedTickets.map((t) => ({
        taskId: t.id,
        key: taskKey(project.keyPrefix, t.number),
        name: t.name,
        status: t.status,
        priority: t.priority,
        forwardedBy: null,
        forwardedAt: t.createdAt.toISOString(),
        assignees: t.assignees.map((a) => a.user.name),
      })),
  ].sort((a, b) => b.forwardedAt.localeCompare(a.forwardedAt));

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name, stages: project.stages },
      issues,
    },
  };
};

const PRIORITY_COLORS: Record<string, string> = { LOW: '#6B7280', NORMAL: '#0369A1', HIGH: '#B45309', URGENT: '#B91C1C' };
const STATE_COLORS: Record<ClientIssueState, { bg: string; fg: string }> = {
  NOT_FIXED: { bg: '#FEE2E2', fg: '#991B1B' },
  IN_PROCESS: { bg: '#E0E7FF', fg: '#3730A3' },
  FIXED: { bg: '#DCFCE7', fg: '#166534' },
};

export default function ClientIssues({ currentUser, project, issues: initial }: Props) {
  const fmt = useFormatDate();
  const [issues, setIssues] = useState(initial);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const options = clientIssueOptions(project.stages);

  async function mark(taskId: string, toStatus: TaskStatus) {
    setSavingId(taskId);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ toStatus }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || 'Could not change the status');
      setIssues((prev) => prev.map((i) => (i.taskId === taskId ? { ...i, status: toStatus } : i)));
    } catch {
      setError('Network error');
    } finally {
      setSavingId(null);
    }
  }

  return (
    <AppShell currentUser={currentUser} project={project}>
      <Link href={`/projects/${project.slug}`} style={{ color: COLORS.primaryDark, fontSize: 13 }} title={`Back to ${project.name}`}>
        ← {project.name}
      </Link>
      <h1 style={{ color: COLORS.ink, margin: '4px 0 16px' }}>Client</h1>

      {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{error}</p>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {issues.map((i) => {
          const state = clientIssueState(i.status);
          const current = options.find((o) => o.state === state);
          return (
            <div key={i.taskId} style={rowStyle}>
              <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                <Link href={`/projects/${project.slug}/tasks/${i.taskId}`} style={{ textDecoration: 'none', color: COLORS.ink, fontWeight: 700 }} title={`Open ${i.key}`}>
                  <span style={{ color: '#aaa', fontWeight: 400 }}>{i.key}</span> {i.name}
                </Link>
                <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>
                  {fmt(i.forwardedAt)}
                  {i.forwardedBy ? ` · ${i.forwardedBy}` : ''}
                </div>
              </div>
              <span style={{ ...chip, background: PRIORITY_COLORS[i.priority] ?? COLORS.ink, color: '#fff' }}>{i.priority}</span>
              <select
                value={current?.status ?? i.status}
                disabled={savingId === i.taskId}
                onChange={(e) => {
                  const picked = e.target.value as TaskStatus;
                  if (clientIssueState(picked) !== state) mark(i.taskId, picked);
                }}
                style={{ ...selectStyle, background: STATE_COLORS[state].bg, color: STATE_COLORS[state].fg }}
                aria-label={`Status of ${i.key}`}
              >
                {options.map((o) => (
                  <option key={o.state} value={o.status}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
        {issues.length === 0 && <p style={{ color: '#aaa', fontSize: 14 }}>No client issues yet.</p>}
      </div>
    </AppShell>
  );
}

const rowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 14, padding: '12px 16px' };
const chip: CSSProperties = { padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center' };
const selectStyle: CSSProperties = { width: 150, padding: '7px 10px', borderRadius: 999, border: 'none', font: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' };
