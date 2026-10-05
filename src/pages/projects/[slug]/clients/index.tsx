import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { DeployTarget, TaskStatus, TaskType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { canReplyToClient, type ClientChatMessage } from '@/lib/clientChat';
import { ALL_STATUSES, BOARD_COLUMNS, STATUS_ACCENTS, STATUS_LABELS } from '@/lib/statusFlow';
import { COLORS } from '@/lib/theme';
import { rowNavProps } from '@/hooks/useRowNav';
import AppShell from '@/components/AppShell';
import ClientChatMessageList from '@/components/ClientChatMessageList';
import ClientChatComposer from '@/components/ClientChatComposer';
import { TYPE_COLORS, TYPE_LABELS } from '@/lib/taskTypes';
import { useFormatDate } from '@/hooks/useCalendarMode';

type ClientRow = {
  userId: string;
  companyName: string;
  contactName: string;
  unreadCount: number;
};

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
  clients: ClientRow[];
  canReply: boolean;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const profiles = await prisma.clientProfile.findMany({
    where: { projectId: project.id },
    include: { user: true },
    orderBy: { createdAt: 'asc' },
  });

  const clients: ClientRow[] = await Promise.all(
    profiles.map(async (p) => {
      // No persisted read-cursor on the staff side — "unread" is every client message
      // sent since the last staff reply (or all of them, if staff never replied).
      const lastStaffMessage = await prisma.clientMessage.findFirst({
        where: { projectId: project.id, clientUserId: p.userId, senderId: { not: p.userId } },
        orderBy: { createdAt: 'desc' },
      });
      const unreadCount = await prisma.clientMessage.count({
        where: {
          projectId: project.id,
          clientUserId: p.userId,
          senderId: p.userId,
          ...(lastStaffMessage ? { createdAt: { gt: lastStaffMessage.createdAt } } : {}),
        },
      });
      return {
        userId: p.userId,
        companyName: p.companyName,
        contactName: p.user.name,
        unreadCount,
      };
    })
  );

  const canReply = await canReplyToClient(session.user.id, session.user.role, project.id);

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name },
      clients,
      canReply,
    },
  };
};

function initials(name: string) {
  return name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

const AVATAR_COLORS = ['#0369A1', '#B45309', '#4D7C0F', '#7C3AED', '#BE123C', '#0F766E'];
function avatarColor(userId: string) {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

const DEPLOY_TARGET_COLORS: Record<DeployTarget, string> = {
  STAGING: '#0369A1',
  PRODUCTION: '#B45309',
};

const DEPLOY_TARGET_LABELS: Record<DeployTarget, string> = {
  STAGING: 'Staging',
  PRODUCTION: 'Production',
};

const POLL_MS = 5000;

export default function ProjectClients({ currentUser, project, clients, canReply }: Props) {
  const router = useRouter();
  const fmt = useFormatDate();
  const [openId, setOpenId] = useState<string | null>(null);
  const [chatCollapsed, setChatCollapsed] = useState(false);
  const [messages, setMessages] = useState<ClientChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tasks, setTasks] = useState<TaskCard[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const openClient = clients.find((c) => c.userId === openId) ?? null;

  const byStatus = new Map<TaskStatus, TaskCard[]>();
  for (const status of BOARD_COLUMNS) byStatus.set(status, []);
  for (const task of tasks) byStatus.get(task.status)?.push(task);

  async function loadMessages(clientUserId: string) {
    try {
      const res = await fetch(`/api/projects/${project.slug}/clients/${clientUserId}/messages`);
      if (!res.ok) return;
      const data = await res.json();
      setMessages(data.messages);
    } catch {
      // transient poll failure — try again next tick
    }
  }

  async function loadTasks(clientUserId: string) {
    try {
      const res = await fetch(`/api/projects/${project.slug}/clients/${clientUserId}/tasks`);
      if (!res.ok) return;
      const data = await res.json();
      setTasks(data.tasks ?? []);
    } catch {
      setTasks([]);
    }
  }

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

  function openThread(client: ClientRow) {
    if (openId === client.userId) {
      setOpenId(null);
      return;
    }
    setOpenId(client.userId);
    setChatCollapsed(false);
    setMessages([]);
    setTasks([]);
    setError(null);
    setBoardError(null);
    loadMessages(client.userId);
    loadTasks(client.userId);
  }

  useEffect(() => {
    if (!openClient) return;
    const interval = setInterval(() => {
      if (!document.hidden) loadMessages(openClient.userId);
    }, POLL_MS);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openClient?.userId]);

  async function sendText(body: string) {
    if (!body.trim() || !openClient) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/clients/${openClient.userId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: body.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to send message');
        return;
      }
      setMessages((prev) => [...prev, data.message]);
    } catch {
      setError('Network error');
    } finally {
      setSending(false);
    }
  }

  async function sendAttachment(kind: 'image' | 'file' | 'voice', file: File | Blob, filename: string, caption?: string) {
    if (!openClient) return;
    setSending(true);
    setError(null);
    try {
      const form = new FormData();
      form.append(kind, file, filename);
      if (caption?.trim()) form.append('body', caption.trim());
      const res = await fetch(`/api/projects/${project.slug}/clients/${openClient.userId}/messages/upload`, {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to send attachment');
        return;
      }
      setMessages((prev) => [...prev, data.message]);
    } catch {
      setError('Network error');
    } finally {
      setSending(false);
    }
  }

  return (
    <AppShell currentUser={currentUser} project={project}>
      <Link href={`/projects/${project.slug}`} style={{ color: COLORS.primaryDark, fontSize: 13 }} title={`Back to ${project.name}`}>
        ← {project.name}
      </Link>
      <h1 style={{ color: COLORS.ink, marginTop: 4 }}>Client Messages</h1>
      <p style={{ color: '#888', fontSize: 13, marginTop: -8 }}>1:1 conversations with this project&rsquo;s business contacts.</p>

      <div style={gridStyle}>
        {clients.map((c) => (
          <button
            key={c.userId}
            type="button"
            style={tileStyle}
            onClick={() => openThread(c)}
            title={`Open messages with ${c.contactName}`}
          >
            <span style={{ ...avatarStyle, background: avatarColor(c.userId) }}>
              {initials(c.contactName)}
              {c.unreadCount > 0 && <span style={badgeStyle}>{c.unreadCount > 9 ? '9+' : c.unreadCount}</span>}
            </span>
            <span style={tileNameStyle}>{c.contactName}</span>
            <span style={tileCompanyStyle}>{c.companyName}</span>
          </button>
        ))}
        {clients.length === 0 && (
          <p style={{ color: '#aaa', fontSize: 13 }}>
            No business contacts on this project yet — add one from{' '}
            <Link href="/admin/business" style={{ color: COLORS.primaryDark }} title="Go to the Business Directory">
              the Business Directory
            </Link>
            .
          </p>
        )}
      </div>

      {openClient && (
        <>
          <h2 style={{ color: COLORS.ink, fontSize: 16, marginTop: 28 }}>
            {openClient.contactName}&rsquo;s tickets
          </h2>
          {boardError && (
            <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>{boardError}</p>
          )}
          <div className="styled-scroll" style={{ display: 'flex', gap: 14, overflowX: 'auto', marginTop: 8, paddingBottom: 12 }}>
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
        </>
      )}

      {openClient && (
        <div style={floatingWrapperStyle}>
          {!chatCollapsed && (
            <div style={panelStyle}>
              <div style={panelHeaderStyle}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ ...panelAvatarStyle, background: avatarColor(openClient.userId) }}>
                    {initials(openClient.contactName)}
                  </span>
                  <div>
                    <strong style={{ color: COLORS.ink }}>{openClient.contactName}</strong>{' '}
                    <span style={{ color: '#888' }}>· {openClient.companyName}</span>
                  </div>
                </div>
                <button type="button" style={closeButtonStyle} onClick={() => setChatCollapsed(true)} title="Close chat">
                  ×
                </button>
              </div>

              {error && (
                <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', margin: '8px 12px', borderRadius: 4 }}>
                  {error}
                </p>
              )}

              <ClientChatMessageList
                messages={messages.map((m) => ({ ...m, fromClient: !m.fromClient }))}
                mentionCandidates={[]}
                compact
              />

              {canReply ? (
                <ClientChatComposer
                  mentionCandidates={[]}
                  sending={sending}
                  compact
                  onSendText={sendText}
                  onSendAttachment={sendAttachment}
                />
              ) : (
                <p style={leadOnlyNoteStyle}>Only the project lead can reply to client messages.</p>
              )}
            </div>
          )}

          <button
            type="button"
            style={{ ...floatingChatButtonStyle, background: avatarColor(openClient.userId) }}
            onClick={() => setChatCollapsed((c) => !c)}
            aria-label={chatCollapsed ? `Show chat with ${openClient.contactName}` : `Hide chat with ${openClient.contactName}`}
            title={openClient.contactName}
          >
            {initials(openClient.contactName)}
          </button>
        </div>
      )}
    </AppShell>
  );
}

const floatingWrapperStyle: CSSProperties = {
  position: 'fixed',
  bottom: 20,
  right: 20,
  zIndex: 50,
};

const floatingChatButtonStyle: CSSProperties = {
  width: 56,
  height: 56,
  borderRadius: '50%',
  border: 'none',
  color: '#fff',
  fontSize: 18,
  fontWeight: 700,
  cursor: 'pointer',
  boxShadow: '0 6px 16px rgba(0,0,0,0.2)',
};

const gridStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 20,
  marginTop: 20,
};

const tileStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 6,
  width: 100,
  border: 'none',
  background: 'none',
  cursor: 'pointer',
  padding: 0,
};

const avatarStyle: CSSProperties = {
  position: 'relative',
  width: 64,
  height: 64,
  borderRadius: '50%',
  color: '#fff',
  fontSize: 20,
  fontWeight: 700,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxShadow: '0 4px 10px rgba(0,0,0,0.12)',
};

const badgeStyle: CSSProperties = {
  position: 'absolute',
  top: -4,
  right: -4,
  background: COLORS.danger,
  color: '#fff',
  fontSize: 11,
  fontWeight: 700,
  borderRadius: 10,
  minWidth: 18,
  height: 18,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '0 4px',
  border: '2px solid #fff',
};

const tileNameStyle: CSSProperties = {
  fontSize: 13,
  fontWeight: 600,
  color: COLORS.ink,
  textAlign: 'center',
};

const tileCompanyStyle: CSSProperties = {
  fontSize: 11,
  color: '#888',
  textAlign: 'center',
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

const panelStyle: CSSProperties = {
  position: 'absolute',
  bottom: 68,
  right: 0,
  width: 340,
  height: 460,
  border: `1px solid ${COLORS.border}`,
  borderRadius: 10,
  background: '#fff',
  display: 'flex',
  flexDirection: 'column',
  boxShadow: '0 12px 32px rgba(0,0,0,0.18)',
  overflow: 'hidden',
};

const panelAvatarStyle: CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: '50%',
  color: '#fff',
  fontSize: 12,
  fontWeight: 700,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
};

const panelHeaderStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '10px 14px',
  borderBottom: `1px solid ${COLORS.border}`,
  fontSize: 13,
};

const closeButtonStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  cursor: 'pointer',
  fontSize: 18,
  lineHeight: 1,
  color: '#888',
};

const leadOnlyNoteStyle: CSSProperties = {
  padding: 12,
  margin: 0,
  borderTop: `1px solid ${COLORS.border}`,
  fontSize: 12,
  color: '#888',
  textAlign: 'center',
};
