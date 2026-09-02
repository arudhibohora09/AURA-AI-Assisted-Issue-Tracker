import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { TaskStatus, TaskType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { ALL_STATUSES, BOARD_COLUMNS, STATUS_ACCENTS, STATUS_LABELS } from '@/lib/statusFlow';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';

type TaskCard = {
  id: string;
  name: string;
  status: TaskStatus;
  priority: string;
  taskType: TaskType;
  isHalted: boolean;
  deadline: string | null;
  assignees: string[];
};

type Props = {
  currentUser: { name: string; role: string };
  project: { id: string; name: string; slug: string; clientName: string };
  tasks: TaskCard[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const tasks = await prisma.task.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: 'desc' },
    include: { assignees: { include: { user: true } } },
  });

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { id: project.id, name: project.name, slug: project.slug, clientName: project.clientName },
      tasks: tasks.map((t) => ({
        id: t.id,
        name: t.name,
        status: t.status,
        priority: t.priority,
        taskType: t.taskType,
        isHalted: t.isHalted,
        deadline: t.deadline ? t.deadline.toISOString() : null,
        assignees: t.assignees.map((a) => a.user.name),
      })),
    },
  };
};

const TYPE_COLORS: Record<TaskType, string> = {
  FEATURE: COLORS.ink,
  BUG_FIXES: '#B45309',
  MISCELLANEOUS: '#6B7280',
};

const TYPE_LABELS: Record<TaskType, string> = {
  FEATURE: 'Feature',
  BUG_FIXES: 'Bug Fix',
  MISCELLANEOUS: 'Misc',
};

function initials(name: string) {
  return name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export default function ProjectBoard({ currentUser, project, tasks: initialTasks }: Props) {
  const [tasks, setTasks] = useState(initialTasks);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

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

  const byStatus = new Map<TaskStatus, TaskCard[]>();
  for (const status of BOARD_COLUMNS) byStatus.set(status, []);
  for (const task of tasks) byStatus.get(task.status)?.push(task);

  return (
    <AppShell currentUser={currentUser}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <Link href="/projects" style={{ color: COLORS.primaryDark, fontSize: 13 }}>
            ← All projects
          </Link>
          <h1 style={{ margin: '4px 0 0', color: COLORS.ink }}>{project.name}</h1>
          <p style={{ color: '#666', margin: 0 }}>{project.clientName}</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Link href={`/projects/${project.slug}/chat`} style={buttonLinkStyle}>
            Chat
          </Link>
          <a href={`/api/projects/${project.slug}/export`} style={buttonLinkStyle}>
            Export to Excel
          </a>
          <Link href={`/projects/${project.slug}/tasks/new`} style={primaryButtonStyle}>
            New Ticket
          </Link>
        </div>
      </div>

      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>
          {error}
        </p>
      )}

      <div style={{ display: 'flex', gap: 14, overflowX: 'auto', marginTop: 20, paddingBottom: 12 }}>
        {BOARD_COLUMNS.map((status) => {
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
                  borderTopColor: STATUS_ACCENTS[status],
                  background: dragOverColumn === status ? '#FEF3C7' : '#fff',
                }}
              >
                <span>{STATUS_LABELS[status]}</span>
                <span style={countBadgeStyle}>{columnTasks.length}</span>
              </div>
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
                    style={{ ...cardStyle, opacity: draggingId === task.id ? 0.4 : 1, cursor: 'grab' }}
                  >
                    <Link href={`/projects/${project.slug}/tasks/${task.id}`} style={cardTitleStyle}>
                      {task.name}
                    </Link>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                      <span style={{ ...typeTagStyle, background: TYPE_COLORS[task.taskType] }}>
                        {TYPE_LABELS[task.taskType]}
                      </span>
                      {task.isHalted && <span style={haltedTagStyle}>Halted</span>}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                      <div style={{ display: 'flex' }}>
                        {task.assignees.slice(0, 3).map((name, i) => (
                          <span key={name} style={{ ...miniAvatarStyle, marginLeft: i === 0 ? 0 : -6 }} title={name}>
                            {initials(name)}
                          </span>
                        ))}
                      </div>
                      {task.deadline && (
                        <span style={{ fontSize: 11, color: '#888' }}>
                          {new Date(task.deadline).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                        </span>
                      )}
                    </div>
                    <select
                      value={task.status}
                      disabled={savingId === task.id}
                      onChange={(e) => updateStatus(task.id, e.target.value as TaskStatus)}
                      style={moveSelectStyle}
                    >
                      {ALL_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          Move to: {STATUS_LABELS[s]}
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
  color: '#555',
  padding: '10px 10px',
  background: '#fff',
  borderTop: '3px solid',
  borderRadius: '6px 6px 0 0',
  marginBottom: 8,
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
};
