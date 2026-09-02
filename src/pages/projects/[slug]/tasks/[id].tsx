import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { ALL_STATUSES, STATUS_LABELS } from '@/lib/statusFlow';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';

type HistoryEntry = {
  id: string;
  fromStatus: TaskStatus | null;
  toStatus: TaskStatus;
  changedAt: string;
  changedByName: string;
  note: string | null;
};

type SubtaskRow = { id: string; title: string; isDone: boolean };
type TimeLogRow = { id: string; minutes: number; note: string | null; loggedAt: string; userName: string };
type CommentRow = { id: string; body: string; createdAt: string; authorName: string };

type Props = {
  currentUser: { name: string; role: string };
  project: { slug: string; name: string };
  task: {
    id: string;
    name: string;
    description: string;
    rawDescription: string | null;
    status: TaskStatus;
    priority: string;
    taskType: string;
    isHalted: boolean;
    riskLevel: string | null;
    aiSummary: string | null;
    deadline: string | null;
    estimatedMinutes: number | null;
    createdAt: string;
    createdByName: string;
    assignees: string[];
  };
  history: HistoryEntry[];
  subtasks: SubtaskRow[];
  timeLogs: TimeLogRow[];
  comments: CommentRow[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  const id = context.params?.id;
  if (typeof slug !== 'string' || typeof id !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const task = await prisma.task.findFirst({
    where: { id, projectId: project.id },
    include: {
      createdBy: true,
      assignees: { include: { user: true } },
      statusEvents: { orderBy: { changedAt: 'asc' }, include: { changedBy: true } },
      subtasks: { orderBy: { createdAt: 'asc' } },
      timeLogs: { orderBy: { loggedAt: 'asc' }, include: { user: true } },
      comments: { orderBy: { createdAt: 'asc' }, include: { author: true } },
    },
  });
  if (!task) return { notFound: true };

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name },
      task: {
        id: task.id,
        name: task.name,
        description: task.description,
        rawDescription: task.rawDescription,
        status: task.status,
        priority: task.priority,
        taskType: task.taskType,
        isHalted: task.isHalted,
        riskLevel: task.riskLevel,
        aiSummary: task.aiSummary,
        deadline: task.deadline ? task.deadline.toISOString() : null,
        estimatedMinutes: task.estimatedMinutes,
        createdAt: task.createdAt.toISOString(),
        createdByName: task.createdBy.name,
        assignees: task.assignees.map((a) => a.user.name),
      },
      history: task.statusEvents.map((e) => ({
        id: e.id,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        changedAt: e.changedAt.toISOString(),
        changedByName: e.changedBy.name,
        note: e.note,
      })),
      subtasks: task.subtasks.map((s) => ({ id: s.id, title: s.title, isDone: s.isDone })),
      timeLogs: task.timeLogs.map((t) => ({
        id: t.id,
        minutes: t.minutes,
        note: t.note,
        loggedAt: t.loggedAt.toISOString(),
        userName: t.user.name,
      })),
      comments: task.comments.map((c) => ({
        id: c.id,
        body: c.body,
        createdAt: c.createdAt.toISOString(),
        authorName: c.author.name,
      })),
    },
  };
};

export default function TaskDetail({
  currentUser,
  project,
  task: initialTask,
  history: initialHistory,
  subtasks: initialSubtasks,
  timeLogs: initialTimeLogs,
  comments: initialComments,
}: Props) {
  const [task, setTask] = useState(initialTask);
  const [history, setHistory] = useState(initialHistory);
  const [nextStatus, setNextStatus] = useState<TaskStatus>(initialTask.status);
  const [savingStatus, setSavingStatus] = useState(false);
  const [aiLoading, setAiLoading] = useState<'summarize' | 'triage' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [subtasks, setSubtasks] = useState(initialSubtasks);
  const [newSubtask, setNewSubtask] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);

  const [timeLogs, setTimeLogs] = useState(initialTimeLogs);
  const [logMinutes, setLogMinutes] = useState('');
  const [logNote, setLogNote] = useState('');
  const [loggingTime, setLoggingTime] = useState(false);

  const [comments, setComments] = useState(initialComments);
  const [newComment, setNewComment] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  async function addSubtask(e: FormEvent) {
    e.preventDefault();
    if (!newSubtask.trim()) return;
    setAddingSubtask(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}/subtasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newSubtask.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to add subtask');
        return;
      }
      setSubtasks((prev) => [...prev, { id: data.subtask.id, title: data.subtask.title, isDone: false }]);
      setNewSubtask('');
    } catch {
      setError('Network error');
    } finally {
      setAddingSubtask(false);
    }
  }

  async function toggleSubtask(id: string, isDone: boolean) {
    setSubtasks((prev) => prev.map((s) => (s.id === id ? { ...s, isDone } : s)));
    try {
      const res = await fetch(`/api/subtasks/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isDone }),
      });
      if (!res.ok) {
        setSubtasks((prev) => prev.map((s) => (s.id === id ? { ...s, isDone: !isDone } : s)));
        setError('Failed to update subtask');
      }
    } catch {
      setSubtasks((prev) => prev.map((s) => (s.id === id ? { ...s, isDone: !isDone } : s)));
      setError('Network error');
    }
  }

  async function addTimeLog(e: FormEvent) {
    e.preventDefault();
    const minutes = Number(logMinutes);
    if (!Number.isFinite(minutes) || minutes <= 0) return;
    setLoggingTime(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}/timelog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minutes, note: logNote.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to log time');
        return;
      }
      setTimeLogs((prev) => [...prev, data.entry]);
      setLogMinutes('');
      setLogNote('');
    } catch {
      setError('Network error');
    } finally {
      setLoggingTime(false);
    }
  }

  async function addComment(e: FormEvent) {
    e.preventDefault();
    if (!newComment.trim()) return;
    setPostingComment(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: newComment.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to post comment');
        return;
      }
      setComments((prev) => [...prev, data.comment]);
      setNewComment('');
    } catch {
      setError('Network error');
    } finally {
      setPostingComment(false);
    }
  }

  async function updateStatus() {
    if (nextStatus === task.status) return;
    setSavingStatus(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toStatus: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to update status');
        return;
      }
      setTask((t) => ({ ...t, status: data.status }));
      setHistory((h) => [
        ...h,
        {
          id: `local-${Date.now()}`,
          fromStatus: task.status,
          toStatus: data.status,
          changedAt: new Date().toISOString(),
          changedByName: 'You',
          note: null,
        },
      ]);
    } catch {
      setError('Network error');
    } finally {
      setSavingStatus(false);
    }
  }

  async function runAiAction(action: 'summarize' | 'triage') {
    setAiLoading(action);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}/${action}`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Something went wrong');
        return;
      }
      setTask((t) => ({
        ...t,
        aiSummary: action === 'summarize' ? data.aiSummary : t.aiSummary,
        riskLevel: action === 'triage' ? data.riskLevel : t.riskLevel,
      }));
    } catch {
      setError('Network error');
    } finally {
      setAiLoading(null);
    }
  }

  return (
    <AppShell currentUser={currentUser}>
    <div style={{ maxWidth: 860 }}>
      <Link href={`/projects/${project.slug}`} style={{ color: COLORS.primaryDark, fontSize: 13 }}>
        ← {project.name}
      </Link>
      <h1 style={{ marginBottom: 4, color: COLORS.ink }}>{task.name}</h1>
      <p style={{ color: '#888', margin: 0, fontSize: 13 }}>
        Created by {task.createdByName} on {new Date(task.createdAt).toLocaleString()}
        {task.isHalted && <span style={haltedBadgeStyle}>Halted</span>}
      </p>

      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>
          {error}
        </p>
      )}

      <section style={sectionStyle}>
        <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', fontSize: 14 }}>
          <div>
            <strong>Priority</strong>
            <div>{task.priority}</div>
          </div>
          <div>
            <strong>Type</strong>
            <div>{task.taskType}</div>
          </div>
          <div>
            <strong>Deadline</strong>
            <div>{task.deadline ? new Date(task.deadline).toLocaleDateString() : '—'}</div>
          </div>
          <div>
            <strong>Assignees</strong>
            <div>{task.assignees.join(', ') || 'Unassigned'}</div>
          </div>
          <div>
            <strong>Risk</strong>
            <div>{task.riskLevel || '—'}</div>
          </div>
          <div>
            <strong>Time logged</strong>
            <div>
              {timeLogs.reduce((sum, t) => sum + t.minutes, 0)}m
              {task.estimatedMinutes ? ` / ${task.estimatedMinutes}m est.` : ''}
            </div>
          </div>
        </div>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Status</h2>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select value={nextStatus} onChange={(e) => setNextStatus(e.target.value as TaskStatus)}>
            {ALL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <button
            style={secondaryButtonStyle}
            disabled={savingStatus || nextStatus === task.status}
            onClick={updateStatus}
          >
            {savingStatus ? 'Updating…' : 'Update status'}
          </button>
        </div>
        <ul style={{ marginTop: 12, paddingLeft: 18, fontSize: 13, color: '#555' }}>
          {[...history].reverse().map((h) => (
            <li key={h.id}>
              {h.fromStatus ? `${STATUS_LABELS[h.fromStatus]} → ` : 'Created in '}
              {STATUS_LABELS[h.toStatus]} — {h.changedByName}, {new Date(h.changedAt).toLocaleString()}
            </li>
          ))}
        </ul>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Description</h2>
        <p style={{ whiteSpace: 'pre-wrap' }}>{task.description}</p>
        {task.rawDescription && (
          <details style={{ marginTop: 8 }}>
            <summary style={{ cursor: 'pointer', color: '#666', fontSize: 13 }}>Original reporter description</summary>
            <p style={{ whiteSpace: 'pre-wrap', color: '#666' }}>{task.rawDescription}</p>
          </details>
        )}
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>
          Subtasks {subtasks.length > 0 && `(${subtasks.filter((s) => s.isDone).length}/${subtasks.length})`}
        </h2>
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: 14 }}>
          {subtasks.map((s) => (
            <li key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0' }}>
              <input type="checkbox" checked={s.isDone} onChange={(e) => toggleSubtask(s.id, e.target.checked)} />
              <span style={{ textDecoration: s.isDone ? 'line-through' : 'none', color: s.isDone ? '#999' : 'inherit' }}>
                {s.title}
              </span>
            </li>
          ))}
        </ul>
        <form onSubmit={addSubtask} style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input
            style={smallInputStyle}
            value={newSubtask}
            onChange={(e) => setNewSubtask(e.target.value)}
            placeholder="Add a subtask…"
          />
          <button type="submit" style={secondaryButtonStyle} disabled={addingSubtask}>
            Add
          </button>
        </form>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Time Log</h2>
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: 13, color: '#555' }}>
          {timeLogs.map((t) => (
            <li key={t.id} style={{ padding: '3px 0' }}>
              <strong style={{ color: COLORS.ink }}>{t.userName}</strong> logged {t.minutes}m
              {t.note ? ` — ${t.note}` : ''} · {new Date(t.loggedAt).toLocaleString()}
            </li>
          ))}
        </ul>
        <form onSubmit={addTimeLog} style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <input
            style={{ ...smallInputStyle, width: 90 }}
            type="number"
            min={1}
            value={logMinutes}
            onChange={(e) => setLogMinutes(e.target.value)}
            placeholder="Minutes"
          />
          <input
            style={smallInputStyle}
            value={logNote}
            onChange={(e) => setLogNote(e.target.value)}
            placeholder="What did you work on? (optional)"
          />
          <button type="submit" style={secondaryButtonStyle} disabled={loggingTime}>
            Log time
          </button>
        </form>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>Discussion</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {comments.map((c) => (
            <div key={c.id} style={{ fontSize: 14 }}>
              <div style={{ fontSize: 12, color: '#888' }}>
                <strong style={{ color: COLORS.ink }}>{c.authorName}</strong> · {new Date(c.createdAt).toLocaleString()}
              </div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{c.body}</div>
            </div>
          ))}
          {comments.length === 0 && <p style={{ color: '#aaa', fontSize: 13 }}>No comments yet.</p>}
        </div>
        <form onSubmit={addComment} style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <input
            style={smallInputStyle}
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            placeholder="Add a comment…"
          />
          <button type="submit" style={secondaryButtonStyle} disabled={postingComment}>
            Post
          </button>
        </form>
      </section>

      <section style={sectionStyle}>
        <h2 style={h2Style}>AI actions</h2>
        <button style={secondaryButtonStyle} disabled={aiLoading === 'summarize'} onClick={() => runAiAction('summarize')}>
          {aiLoading === 'summarize' ? 'Summarizing…' : 'Summarize'}
        </button>{' '}
        <button style={secondaryButtonStyle} disabled={aiLoading === 'triage'} onClick={() => runAiAction('triage')}>
          {aiLoading === 'triage' ? 'Assessing…' : 'Assess Risk'}
        </button>
        {task.aiSummary && <p style={{ marginTop: 8 }}>{task.aiSummary}</p>}
      </section>
    </div>
    </AppShell>
  );
}

const sectionStyle: CSSProperties = { marginTop: 20, paddingTop: 16, borderTop: `1px solid ${COLORS.border}` };
const h2Style: CSSProperties = { fontSize: 16, marginBottom: 8, color: COLORS.ink };
const secondaryButtonStyle: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 6,
  border: `1px solid ${COLORS.primary}`,
  background: '#fff',
  color: COLORS.primaryDark,
  cursor: 'pointer',
};
const smallInputStyle: CSSProperties = {
  flex: 1,
  padding: '7px 10px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  font: 'inherit',
  fontSize: 13,
};
const haltedBadgeStyle: CSSProperties = {
  marginLeft: 8,
  fontSize: 11,
  color: COLORS.danger,
  background: COLORS.dangerBg,
  padding: '1px 6px',
  borderRadius: 4,
};
