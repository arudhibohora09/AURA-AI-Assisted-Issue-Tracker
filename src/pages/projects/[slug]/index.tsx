import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { DeployTarget, TaskStatus, TaskType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { normalizeStages, BOARD_COLUMNS, STATUS_ACCENTS, STATUS_LABELS } from '@/lib/statusFlow';
import { getActivePresence } from '@/lib/presence';
import { taskKey } from '@/lib/devKeys';
import { latestVersion } from '@/lib/releases';
import { PriorityFlag, priorityEdge } from '@/components/PriorityFlag';
import { COLORS } from '@/lib/theme';
import { rowNavProps } from '@/hooks/useRowNav';
import AppShell from '@/components/AppShell';
import { useProjectPresenceSocket } from '@/hooks/useProjectPresenceSocket';
import type { PresenceHolder } from '@/hooks/useProjectPresenceSocket';
import { TYPE_COLORS, TYPE_LABELS } from '@/lib/taskTypes';
import { useFormatDate } from '@/hooks/useCalendarMode';
import DateInput from '@/components/DateInput';

type TaskCard = {
  id: string;
  number: number;
  name: string;
  status: TaskStatus;
  priority: string;
  taskType: TaskType;
  isHalted: boolean;
  deployTarget: DeployTarget | null;
  deadline: string | null;
  createdAt: string;
  assignees: string[];
  assigneeIds: string[];
  presence: PresenceHolder;
  /** Copies of this ticket in linked projects. */
  linked: { projectName: string; status: TaskStatus }[];
};

const PRIORITY_RANK: Record<string, number> = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };

type SortOrder = 'created-desc' | 'created-asc' | 'priority-high' | 'priority-low' | 'deadline';
const SORT_LABELS: Record<SortOrder, string> = {
  'created-desc': 'Newest first',
  'created-asc': 'Oldest first',
  'priority-high': 'Priority: High → Low',
  'priority-low': 'Priority: Low → High',
  deadline: 'Deadline: Soonest first',
};

type ProjectAnalytics = {
  total: number;
  completed: number;
  reverted: number;
  inProgress: number;
};

type AssigneeStat = {
  userId: string;
  userName: string;
  total: number;
  completed: number;
  inProgress: number;
  minutesLogged: number;
};

type Props = {
  currentUser: { id: string; name: string; role: string };
  project: { id: string; name: string; slug: string; clientName: string; stages: TaskStatus[]; keyPrefix: string | null; version: string | null };
  allProjects: { name: string; slug: string }[];
  tasks: TaskCard[];
  analytics: ProjectAnalytics;
  assigneeStats: AssigneeStat[];
  searchQuery: string;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const q = typeof context.query.q === 'string' ? context.query.q.trim() : '';

  const tasks = await prisma.task.findMany({
    where: {
      projectId: project.id,
      parentTaskId: null,
      // Client issues forwarded by business development are worked on the Client page, not on this board.
      clientConcern: { is: null },
      ...(q
        ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }] }
        : {}),
    },
    orderBy: { createdAt: 'desc' },
    include: { assignees: { include: { user: true } } },
  });

  // Analytics are always derived from the task history recorded as the app itself
  // moves tickets through the board — never a manually maintained number. Each
  // ticket counts once, by its CURRENT status, so Success + Failure + In Progress
  // always add up to Total (a ticket reverted in the past but since moved on isn't
  // double-counted as both).
  const total = tasks.length;
  const completed = tasks.filter((t) => t.status === 'COMPLETED').length;
  const reverted = tasks.filter((t) => t.status === 'REVERTED').length;
  const inProgress = tasks.filter((t) => t.status !== 'COMPLETED' && t.status !== 'REVERTED').length;

  // Where else each shared ticket lives, and how far along it is there.
  const sharedIds = tasks.flatMap((t) => (t.sharedId ? [t.sharedId] : []));
  const copies = sharedIds.length
    ? await prisma.task.findMany({
        where: { sharedId: { in: sharedIds }, projectId: { not: project.id } },
        select: { sharedId: true, status: true, project: { select: { name: true } } },
      })
    : [];

  const presenceMap = await getActivePresence(tasks.map((t) => t.id));
  const allProjects = await prisma.project.findMany({ select: { name: true, slug: true }, orderBy: { name: 'asc' } });

  // Per-assignee workload summary shown in the Assignees picker — entirely derived from
  // the same task/time-log records the rest of the app already writes, never manual entry.
  const timeLogTotals = await prisma.timeLogEntry.groupBy({
    by: ['userId'],
    where: { task: { projectId: project.id } },
    _sum: { minutes: true },
  });
  const minutesByUser = new Map(timeLogTotals.map((t) => [t.userId, t._sum.minutes ?? 0]));

  const statsByUser = new Map<string, AssigneeStat>();
  for (const t of tasks) {
    for (const a of t.assignees) {
      const stat = statsByUser.get(a.userId) ?? {
        userId: a.userId,
        userName: a.user.name,
        total: 0,
        completed: 0,
        inProgress: 0,
        minutesLogged: minutesByUser.get(a.userId) ?? 0,
      };
      stat.total += 1;
      if (t.status === 'COMPLETED') stat.completed += 1;
      else stat.inProgress += 1;
      statsByUser.set(a.userId, stat);
    }
  }
  const assigneeStats = [...statsByUser.values()].sort((a, b) => b.total - a.total);

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      project: { id: project.id, name: project.name, slug: project.slug, clientName: project.clientName, stages: normalizeStages(project.stages), keyPrefix: project.keyPrefix, version: await latestVersion(project.id) },
      allProjects,
      searchQuery: q,
      analytics: { total, completed, reverted, inProgress },
      assigneeStats,
      tasks: tasks.map((t) => ({
        id: t.id,
        number: t.number,
        name: t.name,
        status: t.status,
        priority: t.priority,
        taskType: t.taskType,
        isHalted: t.isHalted,
        deployTarget: t.deployTarget,
        deadline: t.deadline ? t.deadline.toISOString() : null,
        createdAt: t.createdAt.toISOString(),
        assignees: t.assignees.map((a) => a.user.name),
        assigneeIds: t.assignees.map((a) => a.userId),
        presence: presenceMap.get(t.id) ?? null,
        linked: copies.filter((c) => c.sharedId === t.sharedId).map((c) => ({ projectName: c.project.name, status: c.status })),
      })),
    },
  };
};

const DEPLOY_TARGET_COLORS: Record<DeployTarget, string> = {
  STAGING: '#0369A1',
  PRODUCTION: '#B45309',
};

const DEPLOY_TARGET_LABELS: Record<DeployTarget, string> = {
  STAGING: 'Staging',
  PRODUCTION: 'Production',
};

function initials(name: string) {
  return name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export default function ProjectBoard({ currentUser, project, allProjects, tasks: initialTasks, analytics, assigneeStats, searchQuery }: Props) {
  const fmt = useFormatDate();
  const router = useRouter();
  const [tasks, setTasks] = useState(initialTasks);
  // Next.js reuses this component instance when navigating between search queries or
  // projects (same page file), so `useState(initialTasks)` alone would only ever pick
  // up the very first server render — this keeps it in sync on every real navigation.
  useEffect(() => {
    setTasks(initialTasks);
  }, [project.slug, searchQuery]);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFrom, setExportFrom] = useState('');
  const [exportTo, setExportTo] = useState('');

  const [assigneeFilter, setAssigneeFilter] = useState<'all' | 'me' | string>('all');
  const [assigneePickerOpen, setAssigneePickerOpen] = useState(false);
  const [sortOrder, setSortOrder] = useState<SortOrder>('created-desc');

  // Recomputed from the live board so the numbers follow every card move without a reload.
  const liveAnalytics = {
    total: tasks.length,
    completed: tasks.filter((t) => t.status === 'COMPLETED').length,
    reverted: tasks.filter((t) => t.status === 'REVERTED').length,
    inProgress: tasks.filter((t) => t.status !== 'COMPLETED' && t.status !== 'REVERTED').length,
  };

  useProjectPresenceSocket(project.slug, (event) => {
    setTasks((prev) => prev.map((t) => (t.id === event.taskId ? { ...t, presence: event.holder } : t)));
  });

  const visibleTasks = tasks
    .filter((t) => {
      if (assigneeFilter === 'all') return true;
      if (assigneeFilter === 'me') return t.assigneeIds.includes(currentUser.id);
      return t.assigneeIds.includes(assigneeFilter);
    })
    .sort((a, b) => {
      switch (sortOrder) {
        case 'priority-high':
          return (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
        case 'priority-low':
          return (PRIORITY_RANK[b.priority] ?? 9) - (PRIORITY_RANK[a.priority] ?? 9);
        case 'deadline':
          if (!a.deadline && !b.deadline) return 0;
          if (!a.deadline) return 1;
          if (!b.deadline) return -1;
          return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
        case 'created-asc':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'created-desc':
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });

  function runExport(all: boolean) {
    const params = new URLSearchParams();
    if (!all) {
      if (exportFrom) params.set('from', exportFrom);
      if (exportTo) params.set('to', exportTo);
    }
    const qs = params.toString();
    window.location.href = `/api/projects/${project.slug}/export${qs ? `?${qs}` : ''}`;
    setExportOpen(false);
  }

  async function updateStatus(taskId: string, toStatus: TaskStatus) {
    setSavingId(taskId);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to update status');
        return;
      }
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: data.status } : t)));
    } catch {
      setError('Network error');
    } finally {
      setSavingId(null);
    }
  }

  // Only the stages chosen for this project, plus any status that still holds tickets.
  const columns = BOARD_COLUMNS.filter((s) => project.stages.includes(s) || tasks.some((t) => t.status === s));
  const byStatus = new Map<TaskStatus, TaskCard[]>();
  for (const status of columns) byStatus.set(status, []);
  for (const task of visibleTasks) byStatus.get(task.status)?.push(task);

  return (
    <AppShell currentUser={currentUser} project={{ slug: project.slug, name: project.name }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <Link href="/projects" style={{ color: COLORS.primaryDark, fontSize: 13 }} title="Back to all projects">
            ← All projects
          </Link>
          <h1 style={{ margin: '4px 0 0', color: COLORS.ink }}>
            {project.name}
            {project.version && (
              <Link href={`/projects/${project.slug}/development`} style={{ marginLeft: 12, fontSize: 14, fontWeight: 600, color: COLORS.primaryDark, textDecoration: 'none' }} title="Latest release. Open the release history.">
                v{project.version}
              </Link>
            )}
          </h1>
          <p style={{ color: '#666', margin: 0 }}>{project.clientName}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, position: 'relative' }}>
          <Link href={`/projects/${project.slug}/development`} style={buttonLinkStyle} title="Connect GitHub: ticket keys, environments and automation">
            Development
          </Link>
          <Link href={`/projects/${project.slug}/client-issues`} style={buttonLinkStyle} title="Issues the business development team forwarded from the client">
            Client
          </Link>
          <Link href={`/projects/${project.slug}/files`} style={buttonLinkStyle} title="Project documents and every file shared in its conversations">
            Files
          </Link>
          <Link href={`/projects/${project.slug}/team`} style={buttonLinkStyle} title="View this project's team">
            Team
          </Link>
          <button type="button" style={buttonLinkStyle} onClick={() => setExportOpen((o) => !o)} title="Export project tickets to Excel">
            Export to Excel ▾
          </button>
          {exportOpen && (
            <div style={exportPanelStyle}>
              <label style={exportLabelStyle}>
                From
                <DateInput
                  value={exportFrom}
                  onChange={setExportFrom}
                  style={exportDateStyle}
                  title="Start date for the export range"
                />
              </label>
              <label style={exportLabelStyle}>
                To
                <DateInput
                  value={exportTo}
                  onChange={setExportTo}
                  style={exportDateStyle}
                  title="End date for the export range"
                />
              </label>
              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <button type="button" style={primaryButtonStyle} onClick={() => runExport(false)} title="Export tickets in the selected date range">
                  Export
                </button>
                <button type="button" style={buttonLinkStyle} onClick={() => runExport(true)} title="Export all tickets, ignoring the date range">
                  Export All
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div style={analyticsStripStyle}>
        <AnalyticsStat label="Total" value={liveAnalytics.total} />
        <AnalyticsStat label="Success" value={liveAnalytics.completed} color={COLORS.mintText} />
        <AnalyticsStat label="Failure" value={liveAnalytics.reverted} color={liveAnalytics.reverted > 0 ? COLORS.danger : undefined} />
        <AnalyticsStat label="In Progress" value={liveAnalytics.inProgress} />
      </div>

      <div style={toolbarStyle}>
        <select
          style={toolbarSelectStyle}
          value={project.slug}
          onChange={(e) => router.push(`/projects/${e.target.value}`)}
          title="Switch to another project"
        >
          {allProjects.map((p) => (
            <option key={p.slug} value={p.slug}>
              {p.name}
            </option>
          ))}
        </select>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginLeft: 'auto' }}>
          <button
            type="button"
            style={assigneeFilter === 'me' ? pillActiveStyle : pillStyle}
            onClick={() => setAssigneeFilter((f) => (f === 'me' ? 'all' : 'me'))}
            title="Show only tickets assigned to me"
          >
            👤 ME
          </button>
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              style={typeof assigneeFilter === 'string' && !['all', 'me'].includes(assigneeFilter) ? pillActiveStyle : linkPillStyle}
              onClick={() => setAssigneePickerOpen((o) => !o)}
              title="Filter tickets by assignee"
            >
              👥 Assignees
            </button>
            {assigneePickerOpen && (
              <div className="styled-scroll" style={assigneePickerStyle}>
                {assigneeStats.length === 0 && <div style={{ fontSize: 12, color: '#999', padding: '4px 8px' }}>No assignees yet</div>}
                {assigneeStats.map((a) => (
                  <button
                    key={a.userId}
                    type="button"
                    style={assigneePickerItemStyle}
                    onClick={() => {
                      setAssigneeFilter(a.userId);
                      setAssigneePickerOpen(false);
                    }}
                    title={`Show tickets assigned to ${a.userName}`}
                  >
                    <div style={{ fontWeight: 600, color: COLORS.ink }}>{a.userName}</div>
                    <div style={assigneeStatRowStyle}>
                      <span>{a.total} task{a.total === 1 ? '' : 's'}</span>
                      <span style={{ color: COLORS.mintText }}>{a.completed} done</span>
                      <span style={{ color: COLORS.primaryDark }}>{a.inProgress} in progress</span>
                      <span>{a.minutesLogged}m logged</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            style={assigneeFilter === 'all' ? pillActiveStyle : linkPillStyle}
            onClick={() => setAssigneeFilter('all')}
            title="Show all tickets"
          >
            ALL
          </button>
          <select
            style={toolbarSelectStyle}
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as SortOrder)}
            title="Sort tickets"
          >
            {(Object.keys(SORT_LABELS) as SortOrder[]).map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {searchQuery && (
        <p style={{ color: '#666', fontSize: 13 }}>
          Showing tickets matching “{searchQuery}” —{' '}
          <Link href={`/projects/${project.slug}`} title="Clear the search">clear</Link>
        </p>
      )}

      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>
          {error}
        </p>
      )}

      <div className="styled-scroll" style={{ display: 'flex', gap: 14, overflowX: 'auto', marginTop: 20, paddingBottom: 12 }}>
        {columns.map((status) => {
          const columnTasks = byStatus.get(status) ?? [];
          return (
            <div
              key={status}
              style={columnStyle}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverColumn !== status) setDragOverColumn(status);
              }}
              onDragLeave={() => setDragOverColumn((prev) => (prev === status ? null : prev))}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverColumn(null);
                const taskId = e.dataTransfer.getData('text/plain');
                if (taskId) updateStatus(taskId, status);
              }}
            >
              <div
                style={{
                  ...columnHeaderStyle,
                  borderLeftColor: STATUS_ACCENTS[status],
                  background: dragOverColumn === status ? '#FEF3C7' : '#fff',
                }}
              >
                <span style={{ color: STATUS_ACCENTS[status] }}>{STATUS_LABELS[status]}</span>
                <span style={countBadgeStyle}>{columnTasks.length}</span>
              </div>
              <Link
                href={`/projects/${project.slug}/tasks/new?status=${status}`}
                style={addLinkStyle}
                title={`Add a new ticket in ${STATUS_LABELS[status]}`}
              >
                + Add {STATUS_LABELS[status]}
              </Link>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  minHeight: 40,
                  background: dragOverColumn === status ? '#FFFBEB' : 'transparent',
                  borderRadius: 8,
                  padding: dragOverColumn === status ? 4 : 0,
                }}
              >
                {columnTasks.map((task) => (
                  <div
                    key={task.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', task.id);
                      e.dataTransfer.effectAllowed = 'move';
                      setDraggingId(task.id);
                    }}
                    onDragEnd={() => setDraggingId(null)}
                    {...rowNavProps(router, `/projects/${project.slug}/tasks/${task.id}`)}
                    style={{ ...cardStyle, ...priorityEdge(task.priority), position: 'relative', opacity: draggingId === task.id ? 0.4 : 1 }}
                  >
                    <PriorityFlag priority={task.priority} style={{ position: 'absolute', top: 8, right: 8 }} />
                    <Link href={`/projects/${project.slug}/tasks/${task.id}`} style={{ ...cardTitleStyle, paddingRight: 22 }} title={`View ticket: ${task.name}`}>
                      <span style={{ color: '#aaa', fontWeight: 400 }}>{taskKey(project.keyPrefix, task.number)}</span> {task.name}
                    </Link>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      <span style={{ ...typeTagStyle, background: TYPE_COLORS[task.taskType] }}>
                        {TYPE_LABELS[task.taskType]}
                      </span>
                      {task.deployTarget && (
                        <span style={{ ...typeTagStyle, background: DEPLOY_TARGET_COLORS[task.deployTarget] }}>
                          {DEPLOY_TARGET_LABELS[task.deployTarget]}
                        </span>
                      )}
                      {task.isHalted && <span style={haltedTagStyle}>Halted</span>}
                      {task.linked.map((l) => (
                        <span key={l.projectName} style={{ ...typeTagStyle, background: l.status === 'COMPLETED' ? '#12805A' : '#6B7280' }} title={`Also in ${l.projectName}: ${STATUS_LABELS[l.status]}`}>
                          ⇄ {l.projectName}: {STATUS_LABELS[l.status]}
                        </span>
                      ))}
                    </div>
                    {task.presence && task.presence.userId !== currentUser.id && (
                      <div style={presenceTagStyle} title={`Opened by ${task.presence.userName}`}>
                        👀 {task.presence.userName}
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                      <div style={{ display: 'flex' }}>
                        {task.assignees.slice(0, 3).map((name, i) => (
                          <span key={name} style={{ ...miniAvatarStyle, marginLeft: i === 0 ? 0 : -6 }} title={name}>
                            {initials(name)}
                          </span>
                        ))}
                      </div>
                      {task.deadline && task.status !== 'COMPLETED' && (
                        <span
                          style={{
                            fontSize: 11,
                            color: new Date(task.deadline) < new Date() ? COLORS.danger : '#888',
                            fontWeight: new Date(task.deadline) < new Date() ? 700 : 400,
                          }}
                        >
                          {fmt(task.deadline)}
                        </span>
                      )}
                    </div>
                    <select
                      value={task.status}
                      disabled={savingId === task.id}
                      onChange={(e) => updateStatus(task.id, e.target.value as TaskStatus)}
                      style={moveSelectStyle}
                      title={`Move "${task.name}" to a different status`}
                    >
                      {columns.map((s) => (
                        <option key={s} value={s}>
                          {s === task.status ? STATUS_LABELS[s] : `Move to: ${STATUS_LABELS[s]}`}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                {columnTasks.length === 0 && <div style={emptyColumnStyle}>No tasks</div>}
              </div>
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}

function AnalyticsStat({ label, value, color }: { label: string; value: number | string; color?: string }) {
  return (
    <div style={analyticsStatStyle}>
      <div style={{ fontSize: 11, color: '#888' }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 600, color: color ?? COLORS.ink }}>{value}</div>
    </div>
  );
}

const analyticsStripStyle: CSSProperties = {
  display: 'flex',
  gap: 10,
  flexWrap: 'wrap',
  marginTop: 16,
};

const analyticsStatStyle: CSSProperties = {
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  padding: '10px 16px',
  minWidth: 110,
};

const columnStyle: CSSProperties = {
  width: 260,
  flexShrink: 0,
};

const columnHeaderStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  fontSize: 12,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: 0.4,
  padding: '8px 10px',
  background: '#fff',
  borderLeft: '4px solid',
  borderRadius: 4,
};

const addLinkStyle: CSSProperties = {
  display: 'block',
  fontSize: 12,
  color: COLORS.primaryDark,
  textDecoration: 'none',
  padding: '6px 4px',
  marginBottom: 8,
};

const toolbarStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  flexWrap: 'wrap',
  marginTop: 16,
  padding: '10px 12px',
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
};

const toolbarSelectStyle: CSSProperties = {
  padding: '6px 10px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  font: 'inherit',
  fontSize: 13,
};

const pillStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: '6px 14px',
  borderRadius: 20,
  border: `1px solid ${COLORS.border}`,
  background: '#fff',
  color: '#666',
  cursor: 'pointer',
  fontSize: 13,
  fontWeight: 600,
};

const pillActiveStyle: CSSProperties = {
  ...pillStyle,
  border: `1px solid ${COLORS.primary}`,
  background: COLORS.primary,
  color: '#fff',
};

const linkPillStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: '6px 4px',
  border: 'none',
  background: 'none',
  color: COLORS.ink,
  cursor: 'pointer',
  fontSize: 13,
  fontWeight: 600,
};

const assigneePickerStyle: CSSProperties = {
  position: 'absolute',
  top: '100%',
  right: 0,
  marginTop: 6,
  padding: 6,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  boxShadow: '0 8px 20px rgba(0,0,0,0.12)',
  zIndex: 10,
  minWidth: 260,
  maxHeight: 320,
  overflowY: 'auto',
};

const assigneePickerItemStyle: CSSProperties = {
  display: 'block',
  width: '100%',
  textAlign: 'left',
  padding: '8px 10px',
  border: 'none',
  borderBottom: `1px solid ${COLORS.border}`,
  background: 'none',
  cursor: 'pointer',
  fontSize: 13,
  color: COLORS.ink,
  borderRadius: 4,
};

const assigneeStatRowStyle: CSSProperties = {
  display: 'flex',
  gap: 10,
  flexWrap: 'wrap',
  fontSize: 11,
  color: '#888',
  marginTop: 3,
};

const countBadgeStyle: CSSProperties = {
  background: '#eee',
  color: '#555',
  borderRadius: 10,
  padding: '1px 7px',
  fontSize: 11,
};

const cardStyle: CSSProperties = {
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  padding: '10px 12px',
};

const cardTitleStyle: CSSProperties = {
  fontSize: 13,
  fontWeight: 600,
  color: COLORS.ink,
  textDecoration: 'none',
  display: 'block',
};

const typeTagStyle: CSSProperties = {
  color: '#fff',
  fontSize: 10,
  fontWeight: 600,
  padding: '2px 7px',
  borderRadius: 10,
};

const presenceTagStyle: CSSProperties = {
  marginTop: 6,
  fontSize: 10,
  color: '#92400E',
  background: '#FEF3C7',
  border: '1px solid #FDE68A',
  padding: '2px 7px',
  borderRadius: 10,
  display: 'inline-block',
};

const haltedTagStyle: CSSProperties = {
  color: COLORS.danger,
  background: COLORS.dangerBg,
  fontSize: 10,
  fontWeight: 600,
  padding: '2px 7px',
  borderRadius: 10,
};

const miniAvatarStyle: CSSProperties = {
  width: 22,
  height: 22,
  borderRadius: '50%',
  background: COLORS.ink,
  color: '#fff',
  fontSize: 9,
  fontWeight: 700,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: '1.5px solid #fff',
};

const moveSelectStyle: CSSProperties = {
  marginTop: 10,
  width: '100%',
  fontSize: 11,
  padding: '4px 6px',
  borderRadius: 5,
  border: `1px solid ${COLORS.border}`,
  color: '#555',
  background: '#fafafa',
};

const emptyColumnStyle: CSSProperties = {
  fontSize: 12,
  color: '#aaa',
  textAlign: 'center',
  padding: '16px 0',
  border: `1px dashed ${COLORS.border}`,
  borderRadius: 8,
};

const primaryButtonStyle: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
  textDecoration: 'none',
  fontSize: 14,
};

const buttonLinkStyle: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  background: '#fff',
  color: 'inherit',
  textDecoration: 'none',
  cursor: 'pointer',
  font: 'inherit',
  fontSize: 14,
};

const exportPanelStyle: CSSProperties = {
  position: 'absolute',
  top: '100%',
  right: 0,
  marginTop: 6,
  padding: 12,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  boxShadow: '0 8px 20px rgba(0,0,0,0.12)',
  zIndex: 10,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  minWidth: 200,
};

const exportLabelStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  fontSize: 12,
  color: '#666',
};

const exportDateStyle: CSSProperties = {
  padding: '6px 8px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
};

