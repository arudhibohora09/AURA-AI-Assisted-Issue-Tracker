import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { DeployTarget, TaskStatus, TaskType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { ALL_STATUSES, BOARD_COLUMNS, STATUS_ACCENTS, STATUS_LABELS } from '@/lib/statusFlow';
import { COLORS } from '@/lib/theme';
import { rowNavProps } from '@/hooks/useRowNav';
import AppShell from '@/components/AppShell';
import { TYPE_COLORS, TYPE_LABELS } from '@/lib/taskTypes';
import { useFormatDate } from '@/hooks/useCalendarMode';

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
  assignees: string[];
};

type Props = {
  currentUser: { name: string; role: string };
  project: { slug: string; name: string };
  client: { userId: string; contactName: string; companyName: string };
  tasks: TaskCard[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  const clientUserId = context.params?.clientUserId;
  if (typeof slug !== 'string' || typeof clientUserId !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const profile = await prisma.clientProfile.findFirst({
    where: { userId: clientUserId, projectId: project.id },
    include: { user: true },
  });
  if (!profile) return { notFound: true };

  const tasks = await prisma.task.findMany({
    where: { projectId: project.id, createdById: clientUserId, parentTaskId: null },
    orderBy: { createdAt: 'desc' },
    include: { assignees: { include: { user: true } } },
  });

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name },
      client: { userId: profile.userId, contactName: profile.user.name, companyName: profile.companyName },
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
        assignees: t.assignees.map((a) => a.user.name),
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

export default function ClientBoard({ currentUser, project, client, tasks: initialTasks }: Props) {
  const router = useRouter();
  const fmt = useFormatDate();
  const [tasks, setTasks] = useState(initialTasks);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const byStatus = new Map<TaskStatus, TaskCard[]>();
  for (const status of BOARD_COLUMNS) byStatus.set(status, []);
  for (const task of tasks) byStatus.get(task.status)?.push(task);

  async function updateStatus(taskId: string, toStatus: TaskStatus) {
    setSavingId(taskId);
    setBoardError(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBoardError(data.error || 'Failed to update status');
        return;
      }
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: data.status } : t)));
    } catch {
      setBoardError('Network error');
    } finally {
      setSavingId(null);
    }
  }

  return (
    <AppShell currentUser={currentUser} project={project}>
      <Link href={`/projects/${project.slug}/clients`} style={{ color: COLORS.primaryDark, fontSize: 13 }} title="Back to Client Messages">
        ← Client Messages
      </Link>
      <h1 style={{ color: COLORS.ink, marginTop: 4 }}>{client.contactName}</h1>
      <p style={{ color: '#888', fontSize: 13, marginTop: -8 }}>
        {client.companyName} · Message this client from the{' '}
        <Link href={`/projects/${project.slug}/clients`} style={{ color: COLORS.primaryDark }} title="Go to Client Messages">
          Client Messages
        </Link>{' '}
        page
      </p>

      {boardError && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>{boardError}</p>
      )}

      <div className="styled-scroll" style={{ display: 'flex', gap: 14, overflowX: 'auto', marginTop: 16, paddingBottom: 12 }}>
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
                  borderLeftColor: STATUS_ACCENTS[status],
                  background: dragOverColumn === status ? '#FEF3C7' : '#fff',
                }}
              >
                <span style={{ color: STATUS_ACCENTS[status] }}>{STATUS_LABELS[status]}</span>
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
                    {...rowNavProps(router, `/projects/${project.slug}/tasks/${task.id}`)}
                    style={{ ...cardStyle, opacity: draggingId === task.id ? 0.4 : 1 }}
                  >
                    <Link href={`/projects/${project.slug}/tasks/${task.id}`} style={cardTitleStyle} title={`View ticket: ${task.name}`}>
                      <span style={{ color: '#aaa', fontWeight: 400 }}>#{task.number}</span> {task.name}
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
                    </div>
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
                      {ALL_STATUSES.map((s) => (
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
