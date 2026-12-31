import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { canManageSprints } from '@/lib/sprints';
import { getSprintDeadlineStatus } from '@/lib/sprintStatus';
import { daysUntil, getSprintMilestones } from '@/lib/sprintMilestones';
import { normalizeStages, sprintDoneStatuses, sprintStages, STATUS_ACCENTS, STATUS_LABELS } from '@/lib/statusFlow';
import { COLORS } from '@/lib/theme';
import { PriorityFlag, priorityEdge } from '@/components/PriorityFlag';
import AppShell from '@/components/AppShell';
import SprintItems, { type SprintItem } from '@/components/SprintItems';
import { TYPE_COLORS, TYPE_LABELS, type WorkItemType } from '@/lib/taskTypes';
import { useFormatDate } from '@/hooks/useCalendarMode';
import DateInput from '@/components/DateInput';

type SprintTask = SprintItem;

type ProjectTask = {
  id: string;
  number: number;
  name: string;
  taskType: WorkItemType;
  priority: string;
  storyPoints: number | null;
  status: TaskStatus;
  sprintId: string | null;
  sprintName: string | null;
};

type Props = {
  currentUser: { name: string; role: string };
  project: { slug: string; name: string; stages: TaskStatus[] };
  sprint: {
    id: string;
    name: string;
    goal: string | null;
    stages: TaskStatus[];
    endStage: TaskStatus;
    status: 'PLANNED' | 'ACTIVE' | 'COMPLETED';
    devSubmissionDate: string | null;
    qaHandoverDate: string | null;
    startDate: string;
    endDate: string;
    createdByName: string;
  };
  tasks: SprintTask[];
  projectTasks: ProjectTask[];
  otherSprints: { id: string; name: string }[];
  canManage: boolean;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  const sprintId = context.params?.sprintId;
  if (typeof slug !== 'string' || typeof sprintId !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const sprint = await prisma.sprint.findFirst({
    where: { id: sprintId, projectId: project.id },
    include: { createdBy: true },
  });
  if (!sprint) return { notFound: true };

  const [tasks, projectTasks, canManage, otherSprints] = await Promise.all([
    prisma.task.findMany({
      where: { sprintId: sprint.id, parentTaskId: null },
      orderBy: { number: 'asc' },
      include: {
        assignees: { include: { user: true } },
        statusEvents: { where: { toStatus: 'COMPLETED' }, orderBy: { changedAt: 'desc' }, take: 1, select: { changedAt: true } },
      },
    }),
    prisma.task.findMany({
      where: { projectId: project.id, parentTaskId: null, clientConcern: { is: null } },
      orderBy: { number: 'desc' },
      select: { id: true, number: true, name: true, taskType: true, priority: true, storyPoints: true, status: true, sprintId: true, sprint: { select: { name: true } } },
      take: 500,
    }),
    canManageSprints(session.user.id, session.user.role, project.id),
    prisma.sprint.findMany({
      where: { projectId: project.id, status: { not: 'COMPLETED' }, id: { not: sprint.id } },
      orderBy: { startDate: 'asc' },
      select: { id: true, name: true },
    }),
  ]);

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name, stages: normalizeStages(project.stages) },
      sprint: {
        id: sprint.id,
        name: sprint.name,
        goal: sprint.goal,
        status: sprint.status,
        stages: sprintStages(sprint.stages, project.stages),
        endStage: sprint.endStage,
        devSubmissionDate: sprint.devSubmissionDate ? sprint.devSubmissionDate.toISOString() : null,
        qaHandoverDate: sprint.qaHandoverDate ? sprint.qaHandoverDate.toISOString() : null,
        startDate: sprint.startDate.toISOString(),
        endDate: sprint.endDate.toISOString(),
        createdByName: sprint.createdBy.name,
      },
      tasks: tasks.map((t) => ({
        id: t.id,
        number: t.number,
        name: t.name,
        status: t.status,
        priority: t.priority,
        taskType: t.taskType,
        storyPoints: t.storyPoints,
        assignees: t.assignees.map((a) => a.user.name),
      })),
      projectTasks: projectTasks.map(({ sprint: s, ...rest }) => ({ ...rest, sprintName: s?.name ?? null })),
      otherSprints,
      canManage,
    },
  };
};

const DEADLINE_STYLES: Record<string, { color: string; bg: string }> = {
  overdue: { color: COLORS.danger, bg: COLORS.dangerBg },
  'due-soon': { color: '#92400E', bg: '#FEF3C7' },
  upcoming: { color: COLORS.mintText, bg: COLORS.mintTint },
  'not-started': { color: '#666', bg: '#f2f1ed' },
};

function deadlineLabel(status: string, daysRemaining: number): string {
  if (status === 'not-started') return `Starts in ${daysRemaining}d`;
  if (status === 'overdue') return `Overdue by ${Math.abs(daysRemaining)}d`;
  if (daysRemaining === 0) return 'Ends today';
  return `Ends in ${daysRemaining}d`;
}

export default function SprintDetail({ currentUser, project, sprint, tasks: initialTasks, projectTasks: initialProjectTasks, otherSprints, canManage }: Props) {
  const fmt = useFormatDate();
  const router = useRouter();
  const [tasks, setTasks] = useState(initialTasks);
  const [projectTasks, setProjectTasks] = useState(initialProjectTasks);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(sprint.name);
  const [editGoal, setEditGoal] = useState(sprint.goal ?? '');
  const [editStart, setEditStart] = useState(sprint.startDate.slice(0, 10));
  const [editEnd, setEditEnd] = useState(sprint.endDate.slice(0, 10));
  const [editDev, setEditDev] = useState(sprint.devSubmissionDate ? sprint.devSubmissionDate.slice(0, 10) : '');
  const [editQa, setEditQa] = useState(sprint.qaHandoverDate ? sprint.qaHandoverDate.slice(0, 10) : '');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [picked, setPicked] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [moveTo, setMoveTo] = useState('backlog');

  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ created: { rowNumber: number; id: string; name: string; warnings: string[] }[]; skipped: { rowNumber: number; reason: string }[] } | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const { status, daysRemaining } = getSprintDeadlineStatus(new Date(sprint.startDate), new Date(sprint.endDate));
  const badge = DEADLINE_STYLES[status];
  const total = tasks.length;
  const doneStatuses = sprintDoneStatuses(sprint.endStage);
  const completed = tasks.filter((t) => doneStatuses.includes(t.status)).length;
  const reverted = tasks.filter((t) => t.status === 'REVERTED').length;
  const inProgress = total - completed - reverted;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  const isCompleted = sprint.status === 'COMPLETED';
  const unfinishedCount = total - completed;

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/sprints/${sprint.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editName.trim(), goal: editGoal.trim(), startDate: editStart, endDate: editEnd, devSubmissionDate: editDev || null, qaHandoverDate: editQa || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save sprint');
        return;
      }
      setEditing(false);
      router.replace(router.asPath);
    } catch {
      setError('Network error');
    } finally {
      setSaving(false);
    }
  }

  async function deleteSprint() {
    if (!window.confirm(`Delete "${sprint.name}"? Its tasks stay on the board, just unlinked from this sprint.`)) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/sprints/${sprint.id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Failed to delete sprint');
        return;
      }
      router.push(`/projects/${project.slug}/sprints`);
    } catch {
      setError('Network error');
    } finally {
      setDeleting(false);
    }
  }

  async function runLifecycle(action: 'start' | 'complete') {
    setTransitioning(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/sprints/${sprint.id}/lifecycle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, moveTo }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `Failed to ${action} sprint`);
        return;
      }
      setCompleting(false);
      router.replace(router.asPath);
    } catch {
      setError('Network error');
    } finally {
      setTransitioning(false);
    }
  }

  async function addPickedToSprint() {
    if (picked.length === 0) return;
    setAdding(true);
    setError(null);
    try {
      const results = await Promise.all(
        picked.map(async (id) => {
          const res = await fetch(`/api/tasks/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sprintId: sprint.id }),
          });
          const data = await res.json().catch(() => ({}));
          return { id, ok: res.ok, assignees: (data.task?.assignees ?? []) as string[], error: data.error as string | undefined };
        })
      );
      const okIds = new Set(results.filter((r) => r.ok).map((r) => r.id));
      const failed = results.find((r) => !r.ok);
      if (failed) setError(failed.error || 'Some items could not be added to the sprint');
      const added = projectTasks.filter((t) => okIds.has(t.id));
      setTasks((prev) => [
        ...prev,
        ...added.map((t) => ({
          id: t.id,
          number: t.number,
          name: t.name,
          // Joining a sprint never changes a task's stage or who is on it.
          status: t.status,
          priority: t.priority,
          taskType: t.taskType,
          storyPoints: t.storyPoints,
          assignees: results.find((r) => r.id === t.id)?.assignees ?? [],
        })),
      ]);
      setProjectTasks((prev) => prev.map((t) => (okIds.has(t.id) ? { ...t, sprintId: sprint.id, sprintName: sprint.name } : t)));
      setPicked((prev) => prev.filter((id) => !okIds.has(id)));
      router.replace(router.asPath);
    } catch {
      setError('Network error');
    } finally {
      setAdding(false);
    }
  }

  async function importFromExcel(file: File) {
    setImporting(true);
    setError(null);
    setImportResult(null);
    try {
      const form = new FormData();
      form.append('file', file, file.name);
      const res = await fetch(`/api/projects/${project.slug}/sprints/${sprint.id}/import-tasks`, { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to import work items');
        return;
      }
      setImportResult({ created: data.created, skipped: data.skipped });
      if (data.created.length > 0) router.replace(router.asPath);
    } catch {
      setError('Network error');
    } finally {
      setImporting(false);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  }

  async function changeStatus(taskId: string, next: TaskStatus) {
    const previous = tasks.find((t) => t.id === taskId)?.status;
    if (!previous || previous === next) return;
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: next } : t)));
    setProjectTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: next } : t)));
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toStatus: next }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to change status');
      }
      router.replace(router.asPath);
    } catch (err) {
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: previous } : t)));
      setProjectTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: previous } : t)));
      setError(err instanceof Error ? err.message : 'Network error');
    }
  }

  async function removeTaskFromSprint(taskId: string) {
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sprintId: null }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Failed to remove item from sprint');
        return;
      }
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      setProjectTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, sprintId: null, sprintName: null } : t)));
    } catch {
      setError('Network error');
    }
  }

  return (
    <AppShell currentUser={currentUser} project={project}>
      <Link href="/sprints" style={{ color: COLORS.primary, fontSize: 13, fontWeight: 600, textDecoration: 'none' }} title="Back to all sprints">
        Sprints / {project.name} / {sprint.name}
      </Link>

      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>{error}</p>
      )}

      {editing ? (
        <form onSubmit={saveEdit} style={editFormStyle}>
          <label style={labelStyle}>
            Sprint name
            <input style={inputStyle} value={editName} onChange={(e) => setEditName(e.target.value)} required />
          </label>
          <label style={labelStyle}>
            Goal
            <input style={inputStyle} value={editGoal} onChange={(e) => setEditGoal(e.target.value)} />
          </label>
          <div style={{ display: 'flex', gap: 12 }}>
            <label style={{ ...labelStyle, flex: 1 }}>
              Start date
              <DateInput style={inputStyle} value={editStart} onChange={setEditStart} required />
            </label>
            <label style={{ ...labelStyle, flex: 1 }}>
              Final release date
              <DateInput style={inputStyle} value={editEnd} onChange={setEditEnd} required disabled={sprint.status !== 'PLANNED'} title={sprint.status !== 'PLANNED' ? 'Fixed once the sprint has started' : undefined} />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <label style={{ ...labelStyle, flex: '1 1 200px' }}>
              Developer submission to QA
              <DateInput style={inputStyle} value={editDev} onChange={setEditDev} />
            </label>
            <label style={{ ...labelStyle, flex: '1 1 200px' }}>
              QA handover to department
              <DateInput style={inputStyle} value={editQa} onChange={setEditQa} />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" style={primaryButtonStyle} disabled={saving} title="Save changes">
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" style={secondaryButtonStyle} onClick={() => setEditing(false)} title="Cancel editing">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div style={headerCardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h1 style={{ margin: 0, color: COLORS.ink, fontSize: 36 }}>{sprint.name}</h1>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: '#888' }}>
                {fmt(sprint.startDate)} – {fmt(sprint.endDate)} · Planned by{' '}
                {sprint.createdByName}
              </p>
              {sprint.goal && (
                <p style={{ margin: '8px 0 0', fontSize: 14, color: '#444' }}>
                  <b>Goal:</b> {sprint.goal}
                </p>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {sprint.status === 'ACTIVE' && (
                <span style={{ ...deadlineBadgeStyle, color: badge.color, background: badge.bg }}>Active · {deadlineLabel(status, daysRemaining)}</span>
              )}
              {sprint.status === 'PLANNED' && <span style={{ ...deadlineBadgeStyle, color: '#666', background: '#f2f1ed' }}>Planned</span>}
              {isCompleted && <span style={{ ...deadlineBadgeStyle, color: COLORS.mintText, background: COLORS.mintTint }}>Completed</span>}
              {canManage && sprint.status === 'PLANNED' && (
                <button style={primaryButtonStyle} onClick={() => runLifecycle('start')} disabled={transitioning} title="Start this sprint">
                  {transitioning ? 'Starting…' : 'Start sprint'}
                </button>
              )}
              {canManage && sprint.status === 'ACTIVE' && (
                <button style={primaryButtonStyle} onClick={() => setCompleting((c) => !c)} title="Complete this sprint">
                  Complete sprint
                </button>
              )}
              {canManage && (
                <>
                  <button style={secondaryButtonStyle} onClick={() => setEditing(true)} title="Edit this sprint">
                    Edit
                  </button>
                  <button style={dangerButtonStyle} onClick={deleteSprint} disabled={deleting} title="Delete this sprint">
                    {deleting ? 'Deleting…' : 'Delete'}
                  </button>
                </>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 16 }}>
            {getSprintMilestones({
              devSubmissionDate: sprint.devSubmissionDate ? new Date(sprint.devSubmissionDate) : null,
              qaHandoverDate: sprint.qaHandoverDate ? new Date(sprint.qaHandoverDate) : null,
              endDate: new Date(sprint.endDate),
            }).map((m) => {
              const left = daysUntil(m.date);
              const audience = m.key === 'DEV_SUBMISSION' ? 'DEVELOPERS' : m.key === 'QA_HANDOVER' ? 'QA' : 'EVERYONE';
              // "Done" only when the date has passed or everything in the sprint was finished.
              const milestoneDone = isCompleted && (left < 0 || (total > 0 && completed === total));
              const tone = milestoneDone ? '#6c68a0' : left < 0 ? COLORS.danger : left <= 2 ? '#B45309' : COLORS.primary;
              return (
                <div key={m.key} style={milestoneCardStyle}>
                  <div style={{ ...milestoneRingStyle, borderColor: tone }}>
                    <b style={{ fontSize: 16, lineHeight: 1 }}>{milestoneDone ? '✓' : Math.abs(left)}</b>
                    <span style={{ fontSize: 8 }}>{milestoneDone ? 'done' : left < 0 ? 'late' : 'days'}</span>
                  </div>
                  <div>
                    <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', color: COLORS.primary }}>{audience}</div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: COLORS.ink }}>{m.label}</div>
                    <div style={{ fontSize: 12, color: '#4a4768' }}>{fmt(m.date.toISOString().slice(0, 10))}</div>
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ marginTop: 16 }}>
            <div style={progressTrackStyle}>
              <div style={{ ...progressFillStyle, width: `${percent}%` }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#888', marginTop: 4 }}>
              <span>
                {completed} of {total} items done ({percent}%)
              </span>
              <span>
                {inProgress} in progress · {reverted} reverted
              </span>
            </div>
          </div>
        </div>
      )}

      <div style={layoutStyle}>
      <div style={mainColumnStyle}>
      {completing && (
        <div style={importResultStyle}>
          <strong style={{ fontSize: 13, color: COLORS.ink }}>
            {completed} of {total} items done. {unfinishedCount === 0 ? 'Nothing is left over.' : `Move the ${unfinishedCount} unfinished item${unfinishedCount === 1 ? '' : 's'} to:`}
          </strong>
          <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {unfinishedCount > 0 && (
              <select style={inputStyle} value={moveTo} onChange={(e) => setMoveTo(e.target.value)} title="Where unfinished items go">
                <option value="backlog">Backlog</option>
                {otherSprints.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.name}
                  </option>
                ))}
              </select>
            )}
            <button style={primaryButtonStyle} onClick={() => runLifecycle('complete')} disabled={transitioning} title="Complete the sprint">
              {transitioning ? 'Completing…' : 'Complete sprint'}
            </button>
            <button style={secondaryButtonStyle} onClick={() => setCompleting(false)} title="Cancel">
              Cancel
            </button>
          </div>
        </div>
      )}

      <SprintItems
        projectSlug={project.slug}
        stages={sprint.stages}
        items={tasks}
        readOnly={isCompleted}
        importing={importing}
        templateHref={`/api/projects/${project.slug}/sprints/${sprint.id}/import-template`}
        newItemHref={`/projects/${project.slug}/tasks/new?sprintId=${sprint.id}`}
        onImportClick={() => importInputRef.current?.click()}
        onStatusChange={changeStatus}
        onRemove={removeTaskFromSprint}
      >
        <input
          ref={importInputRef}
          type="file"
          accept=".xlsx"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) importFromExcel(file);
          }}
        />
      {importResult && (
        <div style={importResultStyle}>
          <strong style={{ fontSize: 13, color: COLORS.ink }}>
            Imported {importResult.created.length} item{importResult.created.length === 1 ? '' : 's'}
            {importResult.skipped.length > 0 ? `, skipped ${importResult.skipped.length}` : ''}.
          </strong>
          {importResult.created.some((c) => c.warnings.length > 0) && (
            <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12, color: '#92400E' }}>
              {importResult.created
                .filter((c) => c.warnings.length > 0)
                .map((c) => (
                  <li key={c.id}>
                    Row {c.rowNumber} (&ldquo;{c.name}&rdquo;): {c.warnings.join('; ')}
                  </li>
                ))}
            </ul>
          )}
          {importResult.skipped.length > 0 && (
            <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12, color: COLORS.danger }}>
              {importResult.skipped.map((s) => (
                <li key={s.rowNumber}>
                  Row {s.rowNumber}: {s.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      </SprintItems>
      </div>

      {!isCompleted && (
        <aside style={backlogColumnStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: 16, color: COLORS.ink, margin: 0 }}>Project tasks ({projectTasks.length})</h2>
            <button style={primaryButtonStyle} onClick={addPickedToSprint} disabled={picked.length === 0 || adding} title="Add the selected items to this sprint">
              {adding ? 'Adding…' : picked.length > 0 ? `Add ${picked.length} to sprint` : 'Add to sprint'}
            </button>
          </div>
          <p style={{ margin: '6px 0 0', fontSize: 12, color: '#888' }}>Tick the tasks you want in this sprint. Tasks from another sprint are moved here.</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
            {projectTasks.map((t) => {
              const inThisSprint = t.sprintId === sprint.id;
              const done = t.status === 'COMPLETED';
              const locked = inThisSprint || done;
              const note = inThisSprint ? 'In this sprint' : done ? 'Completed' : t.sprintName ? `In ${t.sprintName}` : null;
              return (
                <label key={t.id} style={{ ...taskRowStyle, ...priorityEdge(t.priority), cursor: locked ? 'default' : 'pointer', opacity: locked ? 0.55 : 1, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <PriorityFlag priority={t.priority} />
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={picked.includes(t.id)}
                    onChange={(e) => setPicked((prev) => (e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)))}
                  />
                  <span style={{ ...typeTagStyle, background: TYPE_COLORS[t.taskType] }}>{TYPE_LABELS[t.taskType]}</span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: STATUS_ACCENTS[t.status] }}>{STATUS_LABELS[t.status]}</span>
                  {note && note !== STATUS_LABELS[t.status] && <span style={{ fontSize: 11, color: '#888' }}>· {note}</span>}
                  <span style={{ flex: '1 1 100%', minWidth: 0, fontSize: 14, color: COLORS.ink, overflowWrap: 'anywhere' }}>
                    <span style={{ color: '#aaa' }}>#{t.number}</span> {t.name}
                  </span>
                </label>
              );
            })}
            {projectTasks.length === 0 && <p style={{ color: '#aaa', fontSize: 13 }}>This project has no tasks yet.</p>}
          </div>
        </aside>
      )}
      </div>
    </AppShell>
  );
}

const headerCardStyle: CSSProperties = {
  marginTop: 8,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 20,
  padding: 22,
};

const editFormStyle: CSSProperties = {
  marginTop: 8,
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 20,
  padding: 22,
};

const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#444' };
const inputStyle: CSSProperties = { padding: '10px 14px', borderRadius: 12, border: `1px solid ${COLORS.border}`, font: 'inherit' };

const primaryButtonStyle: CSSProperties = {
  padding: '10px 20px',
  borderRadius: 999,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
  fontSize: 13,
  fontWeight: 700,
  boxShadow: '0 10px 24px rgba(91,75,255,0.3)',
};

const secondaryButtonStyle: CSSProperties = {
  padding: '10px 20px',
  borderRadius: 999,
  border: `1.5px solid ${COLORS.ink}`,
  background: '#fff',
  color: COLORS.ink,
  fontWeight: 700,
  cursor: 'pointer',
  textDecoration: 'none',
  fontSize: 13,
  display: 'inline-block',
};

const dangerButtonStyle: CSSProperties = {
  padding: '10px 20px',
  borderRadius: 999,
  border: `1px solid ${COLORS.danger}`,
  background: '#fff',
  color: COLORS.danger,
  cursor: 'pointer',
  fontSize: 13,
};

const deadlineBadgeStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  padding: '4px 12px',
  borderRadius: 999,
  whiteSpace: 'nowrap',
};

const progressTrackStyle: CSSProperties = {
  height: 10,
  borderRadius: 5,
  background: '#e3e1f5',
  overflow: 'hidden',
};

const progressFillStyle: CSSProperties = {
  height: '100%',
  background: COLORS.mint,
  borderRadius: 5,
  transition: 'width 200ms',
};

const importResultStyle: CSSProperties = {
  marginTop: 10,
  padding: '10px 14px',
  borderRadius: 8,
  background: COLORS.cream,
  border: `1px solid ${COLORS.border}`,
};

const taskRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '8px 12px',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 6,
  background: '#fafafa',
};


const typeTagStyle: CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  color: '#fff',
  padding: '2px 7px',
  borderRadius: 8,
  textTransform: 'uppercase',
  letterSpacing: 0.3,
  whiteSpace: 'nowrap',
};

const pointsStyle: CSSProperties = {
  minWidth: 22,
  textAlign: 'center',
  fontSize: 11,
  fontWeight: 700,
  color: COLORS.ink,
  background: '#f2f1ed',
  borderRadius: 11,
  padding: '2px 7px',
};

const layoutStyle: CSSProperties = { display: 'flex', gap: 20, alignItems: 'flex-start', flexWrap: 'wrap' };
const mainColumnStyle: CSSProperties = { flex: '1 1 480px', minWidth: 0 };
const backlogColumnStyle: CSSProperties = {
  flex: '0 0 340px',
  maxWidth: '100%',
  marginTop: 16,
  position: 'sticky',
  top: 16,
  maxHeight: 'calc(100vh - 32px)',
  overflowY: 'auto',
};

const milestoneChipStyle: CSSProperties = { fontSize: 12, padding: '4px 10px', borderRadius: 14, border: '1px solid', background: '#fff', color: '#333' };

const milestoneCardStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 14, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: '12px 16px', background: '#fff' };
const milestoneRingStyle: CSSProperties = { width: 52, height: 52, borderRadius: '50%', border: '5px solid', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: COLORS.ink };
