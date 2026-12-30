import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { AttachmentKind, DeployTarget, RiskLevel, TaskPriority, TaskStatus, TaskType } from '@prisma/client';
import { canManageDevelopment } from '@/lib/devAccess';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { ALL_STATUSES, normalizeStages, STATUS_LABELS } from '@/lib/statusFlow';
import { renderDescriptionHtml } from '@/lib/richText';
import { formatFileSize, iconForKind, kindForFile } from '@/lib/attachments';
import { getActivePresence } from '@/lib/presence';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';
import RichTextEditor from '@/components/RichTextEditor';
import { usePasteFiles } from '@/hooks/usePasteFiles';
import AssigneeDropdown from '@/components/AssigneeDropdown';
import StatusDot from '@/components/StatusDot';
import { useTaskPresence } from '@/hooks/useTaskPresence';
import type { PresenceHolder } from '@/hooks/useProjectPresenceSocket';
import { TASK_TYPES, TYPE_LABELS } from '@/lib/taskTypes';
import { useFormatDate, DateTime } from '@/hooks/useCalendarMode';
import DateInput from '@/components/DateInput';
import DevelopmentPanel from '@/components/DevelopmentPanel';
import { taskKey } from '@/lib/devKeys';
import { clientIssueOptions, clientIssueState } from '@/lib/clientIssueStatus';
import { minutesLoggedToday } from '@/lib/timeLogReport';
import { canDeleteTask } from '@/lib/taskAccess';
import { getCopies, getLinkedProjects } from '@/lib/sharedTickets';
import { WORKDAY_MINUTES } from '@/lib/timeLogTypes';

type HistoryEntry = {
  id: string;
  fromStatus: TaskStatus | null;
  toStatus: TaskStatus;
  changedAt: string;
  changedByName: string;
  note: string | null;
};

type SubtaskRow = {
  id: string;
  name: string;
  status: TaskStatus;
  priority: string;
  taskType: string;
  assignees: string[];
};
type TimeLogRow = { id: string; minutes: number; note: string | null; loggedAt: string; userName: string };
/** `from` names the linked project a comment or file was added in, when it is not this one. */
type CommentRow = { id: string; body: string; createdAt: string; authorName: string; from?: string | null };
type CopyRow = { id: string; status: TaskStatus; projectName: string; projectSlug: string; ticketKey: string };

type DevLinkRow = {
  id: string;
  kind: 'BRANCH' | 'COMMIT' | 'PULL_REQUEST' | 'DEPLOYMENT';
  title: string;
  url: string | null;
  state: string | null;
  author: string | null;
  branch: string | null;
  baseBranch: string | null;
  sha: string | null;
  environment: string | null;
  createdAt: string;
};

type UserOption = { id: string; name: string };
type SprintOption = { id: string; name: string };
type AttachmentRow = {
  id: string;
  kind: AttachmentKind;
  url: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  caption: string | null;
  from?: string | null;
};

type Props = {
  /** This ticket's copies in linked projects, and the linked projects it is not in yet. */
  copies: CopyRow[];
  shareTargets: { id: string; name: string }[];
  currentUser: { id: string; name: string; role: string };
  project: { id: string; slug: string; name: string; clientName: string; stages: TaskStatus[]; keyPrefix: string | null };
  devLinks: DevLinkRow[];
  task: {
    id: string;
    number: number;
    name: string;
    description: string;
    rawDescription: string | null;
    status: TaskStatus;
    priority: string;
    taskType: string;
    isHalted: boolean;
    riskLevel: string | null;
    storyPoints: number | null;
    /** A lead marked this as a structural change: the release containing it raises the major version. */
    architecturalChange: boolean;
    /** The version this ticket shipped in (X.Y.Z.A), once a production release has happened. */
    releaseVersion: string | null;
    deployTarget: string | null;
    aiSummary: string | null;
    deadline: string | null;
    estimatedMinutes: number | null;
    createdAt: string;
    createdByName: string;
    createdById: string;
    /** Set when business development forwarded this from a client. Developers never see the client's identity. */
    fromClient: { via: string | null } | null;
    assignees: string[];
    assigneeIds: string[];
    attachments: AttachmentRow[];
    parentTask: { id: string; name: string } | null;
    sprintId: string | null;
    sprintName: string | null;
  };
  history: HistoryEntry[];
  subtasks: SubtaskRow[];
  timeLogs: TimeLogRow[];
  comments: CommentRow[];
  users: UserOption[];
  sprints: SprintOption[];
  initialHolder: PresenceHolder;
  todayMinutes: number;
  /** Lead, project manager or admin: may mark a ticket as an architectural change. */
  canFlagMajor: boolean;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  const id = context.params?.id;
  if (typeof slug !== 'string' || typeof id !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const concern = await prisma.clientConcern.findUnique({ where: { taskId: id }, select: { forwardedBy: { select: { name: true } } } });

  const task = await prisma.task.findFirst({
    where: { id, projectId: project.id },
    include: {
      createdBy: true,
      assignees: { include: { user: true } },
      statusEvents: { orderBy: { changedAt: 'asc' }, include: { changedBy: true } },
      subtasks: { orderBy: { createdAt: 'asc' }, include: { assignees: { include: { user: true } } } },
      parentTask: true,
      timeLogs: { orderBy: { loggedAt: 'asc' }, include: { user: true } },
      sprint: true,
      devLinks: { orderBy: { createdAt: 'desc' } },
      release: { select: { version: true } },
    },
  });
  if (!task) return { notFound: true };

  const copies = await getCopies(task);
  const linked = task.parentTaskId || concern || task.taskType === 'CLIENT_CONCERN' ? [] : await getLinkedProjects(project.id);
  const shareTargets = linked.filter((p) => !copies.some((c) => c.projectId === p.id)).map((p) => ({ id: p.id, name: p.name }));
  // Discussion and files are one list across all copies.
  const copyIds = copies.map((c) => c.id);
  const fromName = (taskId: string) => copies.find((c) => c.id === taskId)?.project.name ?? null;
  const [allComments, allAttachments] = await Promise.all([
    prisma.comment.findMany({ where: { taskId: { in: [task.id, ...copyIds] } }, orderBy: { createdAt: 'asc' }, include: { author: true } }),
    prisma.taskAttachment.findMany({ where: { taskId: { in: [task.id, ...copyIds] } }, orderBy: { createdAt: 'asc' } }),
  ]);

  const [users, sprints] = await Promise.all([
    prisma.user.findMany({ where: { isActive: true, role: { not: 'CLIENT' } }, orderBy: { name: 'asc' } }),
    prisma.sprint.findMany({ where: { projectId: project.id }, orderBy: { startDate: 'desc' }, select: { id: true, name: true } }),
  ]);
  const presenceMap = await getActivePresence([task.id]);

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      project: { id: project.id, slug: project.slug, name: project.name, clientName: project.clientName, stages: normalizeStages(project.stages), keyPrefix: project.keyPrefix },
      devLinks: task.devLinks.map((l) => ({
        id: l.id,
        kind: l.kind,
        title: l.title,
        url: l.url,
        state: l.state,
        author: l.author,
        branch: l.branch,
        baseBranch: l.baseBranch,
        sha: l.sha,
        environment: l.environment,
        createdAt: l.createdAt.toISOString(),
      })),
      copies: copies.map((c) => ({ id: c.id, status: c.status, projectName: c.project.name, projectSlug: c.project.slug, ticketKey: taskKey(c.project.keyPrefix, c.number) })),
      shareTargets,
      users: users.map((u) => ({ id: u.id, name: u.name })),
      sprints,
      initialHolder: presenceMap.get(task.id) ?? null,
      todayMinutes: await minutesLoggedToday(session.user.id),
      canFlagMajor: await canManageDevelopment(session.user, project.id),
      task: {
        id: task.id,
        number: task.number,
        name: task.name,
        description: task.description,
        rawDescription: task.rawDescription,
        status: task.status,
        priority: task.priority,
        taskType: task.taskType,
        isHalted: task.isHalted,
        riskLevel: task.riskLevel,
        storyPoints: task.storyPoints,
        architecturalChange: task.architecturalChange,
        releaseVersion: task.release?.version ?? null,
        deployTarget: task.deployTarget,
        aiSummary: task.aiSummary,
        deadline: task.deadline ? task.deadline.toISOString() : null,
        estimatedMinutes: task.estimatedMinutes,
        createdAt: task.createdAt.toISOString(),
        createdByName: concern && task.createdBy.role === 'CLIENT' ? 'Client' : task.createdBy.name,
        createdById: task.createdById,
        fromClient: concern ? { via: concern.forwardedBy?.name ?? null } : null,
        assignees: task.assignees.map((a) => a.user.name),
        assigneeIds: task.assignees.map((a) => a.userId),
        attachments: allAttachments.map((a) => ({
          from: fromName(a.taskId),
          id: a.id,
          kind: a.kind,
          url: `/api/uploads/${a.storagePath}`,
          filename: a.filename,
          mimeType: a.mimeType,
          sizeBytes: a.sizeBytes,
          caption: a.caption,
        })),
        parentTask: task.parentTask ? { id: task.parentTask.id, name: task.parentTask.name } : null,
        sprintId: task.sprintId,
        sprintName: task.sprint?.name ?? null,
      },
      history: task.statusEvents.map((e) => ({
        id: e.id,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        changedAt: e.changedAt.toISOString(),
        changedByName: e.changedBy.name,
        note: e.note,
      })),
      subtasks: task.subtasks.map((s) => ({
        id: s.id,
        name: s.name,
        status: s.status,
        priority: s.priority,
        taskType: s.taskType,
        assignees: s.assignees.map((a) => a.user.name),
      })),
      timeLogs: task.timeLogs.map((t) => ({
        id: t.id,
        minutes: t.minutes,
        note: t.note,
        loggedAt: t.loggedAt.toISOString(),
        userName: t.user.name,
      })),
      comments: allComments.map((c) => ({
        from: fromName(c.taskId),
        id: c.id,
        body: c.body,
        createdAt: c.createdAt.toISOString(),
        authorName: c.author.name,
      })),
    },
  };
};

const PRIORITIES: TaskPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const SEVERITIES: RiskLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const DEPLOY_TARGETS: DeployTarget[] = ['STAGING', 'PRODUCTION'];
const DEPLOY_TARGET_LABELS: Record<DeployTarget, string> = { STAGING: 'Staging', PRODUCTION: 'Production' };
const PRIORITY_COLORS: Record<string, string> = { LOW: '#6B7280', NORMAL: '#0369A1', HIGH: '#B45309', URGENT: '#C0392B' };

const TABS = ['Description', 'Development', 'Sub tasks', 'Assignees', 'Status History', 'Time Log', 'Discussion', 'File'] as const;
type Tab = (typeof TABS)[number];

function initials(name: string) {
  return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

export default function TaskDetail({
  currentUser,
  project,
  task: initialTask,
  devLinks,
  history: initialHistory,
  subtasks: initialSubtasks,
  timeLogs: initialTimeLogs,
  comments: initialComments,
  users,
  sprints,
  initialHolder,
  todayMinutes: initialTodayMinutes,
  canFlagMajor,
  copies,
  shareTargets,
}: Props) {
  const fmt = useFormatDate();
  const router = useRouter();
  const [task, setTask] = useState(initialTask);
  const [history, setHistory] = useState(initialHistory);
  const [nextStatus, setNextStatus] = useState<TaskStatus>(initialTask.status);
  const [savingStatus, setSavingStatus] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { holder: presenceHolder, isHeldByOther } = useTaskPresence({
    projectSlug: project.slug,
    taskId: task.id,
    currentUserId: currentUser.id,
    initialHolder,
  });

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(initialTask.name);
  const [editDescription, setEditDescription] = useState(initialTask.description);
  const [editDescriptionResetKey, setEditDescriptionResetKey] = useState(0);
  const [editPriority, setEditPriority] = useState(initialTask.priority as TaskPriority);
  const [editTaskType, setEditTaskType] = useState(initialTask.taskType as TaskType);
  const [editRiskLevel, setEditRiskLevel] = useState<RiskLevel | ''>((initialTask.riskLevel as RiskLevel) || '');
  const [editDeployTarget, setEditDeployTarget] = useState<DeployTarget | ''>((initialTask.deployTarget as DeployTarget) || '');
  const [editDeadline, setEditDeadline] = useState(initialTask.deadline ? initialTask.deadline.slice(0, 10) : '');
  const [editSprintId, setEditSprintId] = useState(initialTask.sprintId ?? '');
  const [editArchitectural, setEditArchitectural] = useState(initialTask.architecturalChange);
  const [editAssigneeIds, setEditAssigneeIds] = useState<string[]>(initialTask.assigneeIds);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [attachments, setAttachments] = useState(initialTask.attachments);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);

  const [subtasks, setSubtasks] = useState(initialSubtasks);

  const [timeLogs, setTimeLogs] = useState(initialTimeLogs);
  const [logMinutes, setLogMinutes] = useState('');
  const [todayMinutes, setTodayMinutes] = useState(initialTodayMinutes);
  const [logNote, setLogNote] = useState('');
  const [loggingTime, setLoggingTime] = useState(false);

  const [comments, setComments] = useState(initialComments);
  const [newComment, setNewComment] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const [activeTab, setActiveTab] = useState<Tab>('Description');
  const [quickAssigneeIds, setQuickAssigneeIds] = useState(initialTask.assigneeIds);
  const [savingAssignees, setSavingAssignees] = useState(false);

  // Next.js reuses this component instance when navigating between two tasks on this
  // same page template (e.g. a subtask link), so local state must be re-synced from
  // fresh props on every real navigation — useState's initial value only applies once.
  useEffect(() => {
    setTask(initialTask);
    setNextStatus(initialTask.status);
    setEditing(false);
    setAttachments(initialTask.attachments);
    setSubtasks(initialSubtasks);
    setTimeLogs(initialTimeLogs);
    setComments(initialComments);
    setActiveTab('Description');
    setQuickAssigneeIds(initialTask.assigneeIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTask.id]);

  const [sharing, setSharing] = useState(false);

  async function addToProject(projectId: string) {
    setSharing(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}/share`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to share ticket');
        return;
      }
      // Reload the page's data so the new copy appears.
      await router.replace(router.asPath);
    } catch {
      setError('Network error');
    } finally {
      setSharing(false);
    }
  }

  async function saveAssignees() {
    setSavingAssignees(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assigneeIds: quickAssigneeIds }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to update assignees');
        return;
      }
      setTask((t) => ({ ...t, assignees: data.task.assignees, assigneeIds: data.task.assigneeIds }));
    } catch {
      setError('Network error');
    } finally {
      setSavingAssignees(false);
    }
  }

  function startEdit() {
    setEditName(task.name);
    setEditDescription(task.description);
    setEditDescriptionResetKey((k) => k + 1);
    setEditPriority(task.priority as TaskPriority);
    setEditTaskType(task.taskType as TaskType);
    setEditRiskLevel((task.riskLevel as RiskLevel) || '');
    setEditDeployTarget((task.deployTarget as DeployTarget) || '');
    setEditDeadline(task.deadline ? task.deadline.slice(0, 10) : '');
    setEditSprintId(task.sprintId ?? '');
    setEditArchitectural(task.architecturalChange);
    setEditAssigneeIds(task.assigneeIds);
    setEditing(true);
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    const strippedDescription = editDescription.replace(/<[^>]+>/g, '').trim();
    if (!editName.trim() || !strippedDescription) return;
    setSavingEdit(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          description: editDescription,
          priority: editPriority,
          taskType: editTaskType,
          riskLevel: editRiskLevel || null,
          deployTarget: editDeployTarget || null,
          deadline: editDeadline || null,
          sprintId: editSprintId || null,
          // Only sent when it changed, so people who cannot change it can still save everything else.
          ...(editArchitectural !== task.architecturalChange ? { architecturalChange: editArchitectural } : {}),
          assigneeIds: editAssigneeIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to update ticket');
        return;
      }
      setTask((t) => ({
        ...t,
        name: data.task.name,
        description: data.task.description,
        priority: data.task.priority,
        taskType: data.task.taskType,
        riskLevel: data.task.riskLevel,
        storyPoints: data.task.storyPoints,
        deployTarget: data.task.deployTarget,
        deadline: data.task.deadline,
        sprintId: data.task.sprintId,
        sprintName: sprints.find((s) => s.id === data.task.sprintId)?.name ?? null,
        architecturalChange: data.task.architecturalChange,
        assignees: data.task.assignees,
        assigneeIds: data.task.assigneeIds,
      }));
      setEditing(false);
    } catch {
      setError('Network error');
    } finally {
      setSavingEdit(false);
    }
  }

  async function uploadAttachments(fileList: FileList | File[] | null) {
    if (!fileList || fileList.length === 0) return;
    setUploadingAttachment(true);
    setError(null);
    try {
      for (const file of Array.from(fileList)) {
        const kind = kindForFile(file);
        const form = new FormData();
        form.append(kind, file, file.name);
        const res = await fetch(`/api/tasks/${task.id}/attachments`, { method: 'POST', body: form });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || `Failed to upload ${file.name}`);
          continue;
        }
        setAttachments((prev) => [...prev, data.attachment]);
      }
    } catch {
      setError('Network error');
    } finally {
      setUploadingAttachment(false);
      if (attachmentInputRef.current) attachmentInputRef.current.value = '';
    }
  }

  // Ctrl+V anywhere on the ticket (comments, description, any tab) attaches a pasted screenshot or file to the ticket.
  usePasteFiles(async (files) => {
    await uploadAttachments(files);
    setPasteNotice(`${files.length === 1 ? files[0].name : `${files.length} files`} attached to this ticket. Find it in the File tab.`);
    setTimeout(() => setPasteNotice(null), 5000);
  });

  async function deleteTicket() {
    const sharedNote = copies.length > 0 ? ` Only this project's copy is deleted, along with the comments and files added here. ${copies.map((c) => c.projectName).join(', ')} keeps its own.` : '';
    if (!window.confirm(`Delete "${task.name}"? This can't be undone.${sharedNote}`)) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Failed to delete ticket');
        return;
      }
      router.push(task.parentTask ? `/projects/${project.slug}/tasks/${task.parentTask.id}` : `/projects/${project.slug}`);
    } catch {
      setError('Network error');
    } finally {
      setDeleting(false);
    }
  }

  async function toggleSubtaskDone(subtaskId: string, currentStatus: TaskStatus) {
    const toStatus: TaskStatus = currentStatus === 'COMPLETED' ? 'BACKLOG' : 'COMPLETED';
    setSubtasks((prev) => prev.map((s) => (s.id === subtaskId ? { ...s, status: toStatus } : s)));
    try {
      const res = await fetch(`/api/tasks/${subtaskId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toStatus }),
      });
      if (!res.ok) {
        setSubtasks((prev) => prev.map((s) => (s.id === subtaskId ? { ...s, status: currentStatus } : s)));
        setError('Failed to update subtask status');
      }
    } catch {
      setSubtasks((prev) => prev.map((s) => (s.id === subtaskId ? { ...s, status: currentStatus } : s)));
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
      if (typeof data.todayMinutes === 'number') setTodayMinutes(data.todayMinutes);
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
      const previousStatus = task.status;
      setTask((t) => ({ ...t, status: data.status }));
      // Show the change in Status History right away instead of waiting for a reload.
      setHistory((h) => [
        ...h,
        { id: `local-${Date.now()}`, fromStatus: previousStatus, toStatus: data.status, changedAt: new Date().toISOString(), changedByName: currentUser.name, note: null },
      ]);
    } catch {
      setError('Network error');
    } finally {
      setSavingStatus(false);
    }
  }

  return (
    <AppShell currentUser={currentUser} project={project}>
    <div style={{ width: '100%' }}>
      <Link
        href={
          task.parentTask
            ? `/projects/${project.slug}/tasks/${task.parentTask.id}`
            : task.sprintId
              ? `/projects/${project.slug}/sprints/${task.sprintId}`
              : `/projects/${project.slug}`
        }
        style={backLinkStyle}
        title={
          task.parentTask
            ? `Back to ${task.parentTask.name}`
            : task.sprintId
              ? `Back to ${task.sprintName ?? 'the sprint'}`
              : `Back to ${project.name}`
        }
      >
        ← Back
      </Link>

      {isHeldByOther && presenceHolder && (
        <p style={presenceBannerStyle}>
          👀 <strong>{presenceHolder.userName}</strong> already has this ticket open — consider picking a different one
          to avoid working the same thing twice.
        </p>
      )}

      {pasteNotice && (
        <p style={{ color: '#12805A', background: '#E3F9EF', padding: '8px 12px', borderRadius: 6, fontSize: 13 }} role="status">
          {pasteNotice}
        </p>
      )}
      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>
          {error}
        </p>
      )}

      {editing ? (
        <form onSubmit={saveEdit} style={{ ...sectionStyle, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={editLabelStyle}>
            Title
            <input style={editInputStyle} value={editName} onChange={(e) => setEditName(e.target.value)} required />
          </label>
          <label style={editLabelStyle}>
            Description
            <RichTextEditor
              initialValue={editDescription}
              resetKey={editDescriptionResetKey}
              onChange={setEditDescription}
              minHeight={120}
            />
          </label>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <label style={{ ...editLabelStyle, flex: 1 }}>
              Priority
              <select
                style={editInputStyle}
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                title="Choose priority"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ ...editLabelStyle, flex: 1 }}>
              Type
              <select
                style={editInputStyle}
                value={editTaskType}
                onChange={(e) => setEditTaskType(e.target.value as TaskType)}
                title="Choose ticket type"
              >
                {TASK_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ ...editLabelStyle, flex: 1 }}>
              Severity
              <select
                style={editInputStyle}
                value={editRiskLevel}
                onChange={(e) => setEditRiskLevel(e.target.value as RiskLevel | '')}
                title="Choose severity"
              >
                <option value="">—</option>
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ ...editLabelStyle, flex: 1 }}>
              Deadline
              <DateInput
                style={editInputStyle}
                value={editDeadline}
                onChange={setEditDeadline}
                title="Set the deadline for this ticket"
              />
            </label>
            <label style={{ ...editLabelStyle, flex: 1 }}>
              Deploy to
              <select
                style={editInputStyle}
                value={editDeployTarget}
                onChange={(e) => setEditDeployTarget(e.target.value as DeployTarget | '')}
                title="Choose deploy target"
              >
                <option value="">—</option>
                {DEPLOY_TARGETS.map((d) => (
                  <option key={d} value={d}>
                    {DEPLOY_TARGET_LABELS[d]}
                  </option>
                ))}
              </select>
            </label>
            {sprints.length > 0 && (
              <label style={{ ...editLabelStyle, flex: 1 }}>
                Sprint
                <select
                  style={editInputStyle}
                  value={editSprintId}
                  onChange={(e) => setEditSprintId(e.target.value)}
                  title="Assign this ticket to a sprint"
                >
                  <option value="">— No sprint —</option>
                  {sprints.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {!task.releaseVersion && (
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, color: canFlagMajor ? COLORS.ink : '#888' }}>
              <input type="checkbox" checked={editArchitectural} disabled={!canFlagMajor} onChange={(e) => setEditArchitectural(e.target.checked)} style={{ marginTop: 3 }} />
              <span>
                <b>Architectural change</b>
                <span style={{ display: 'block', fontSize: 12, color: '#888' }}>
                  A structural shift. The release that contains this ticket raises the first version number (X).{canFlagMajor ? '' : ' Only a project lead, project manager or admin can change this.'}
                </span>
              </span>
            </label>
          )}
          <label style={editLabelStyle}>
            Assignees
            <AssigneeDropdown users={users} selectedIds={editAssigneeIds} onChange={setEditAssigneeIds} />
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" style={primaryButtonStyle} disabled={savingEdit} title="Save changes to this ticket">
              {savingEdit ? 'Saving…' : 'Save changes'}
            </button>
            <button type="button" style={secondaryButtonStyle} onClick={() => setEditing(false)} title="Cancel editing">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          {task.fromClient && (
            <div style={clientBannerStyle} role="note">
              <b>Reported by a client</b>
              {task.fromClient.via ? (
                <>
                  {' '}
                  and forwarded by <b>{task.fromClient.via}</b> (business development).
                </>
              ) : (
                '.'
              )}{' '}
              The description below is the business team&apos;s brief. Have a question? Comment on this ticket and they will ask the client.
            </div>
          )}
          <div style={detailHeaderStyle}>
            <div style={{ minWidth: 0 }}>
              <div style={dateRowStyle}>📅 {fmt(task.createdAt)}</div>
              <h1 style={{ margin: '6px 0 4px', color: COLORS.ink, fontSize: 22 }}>
                <span style={{ color: '#aaa', fontWeight: 400 }}>{taskKey(project.keyPrefix, task.number)}</span> {task.name}
              </h1>
              <p style={{ color: '#888', margin: '0 0 10px', fontSize: 13 }}>
                {task.parentTask ? task.parentTask.name : project.name} · {STATUS_LABELS[task.status]}
                {task.isHalted && <span style={haltedBadgeStyle}>Halted</span>}
              </p>
              <span style={{ ...priorityChipStyle, background: PRIORITY_COLORS[task.priority] ?? COLORS.ink }}>
                {task.priority}
              </span>
              {task.releaseVersion && (
                <Link href={`/projects/${project.slug}/development`} style={sprintChipStyle} title={`Shipped in release ${task.releaseVersion}`}>
                  Released in {task.releaseVersion}
                </Link>
              )}
              {task.architecturalChange && (
                <span style={sprintChipStyle} title="A lead marked this as an architectural change">
                  Architectural change
                </span>
              )}
              {task.sprintName && (
                <Link
                  href={`/projects/${project.slug}/sprints`}
                  style={sprintChipStyle}
                  title={`Part of sprint: ${task.sprintName}`}
                >
                  🏁 {task.sprintName}
                </Link>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10, flexShrink: 0 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {task.fromClient ? (
                  // Client issues have three simple states instead of the full pipeline.
                  <select
                    style={editInputStyle}
                    value={clientIssueOptions(project.stages).find((o) => o.state === clientIssueState(nextStatus))?.status ?? nextStatus}
                    onChange={(e) => {
                      const picked = e.target.value as TaskStatus;
                      setNextStatus(clientIssueState(picked) === clientIssueState(task.status) ? task.status : picked);
                    }}
                    title="Mark this client issue"
                  >
                    {clientIssueOptions(project.stages).map((o) => (
                      <option key={o.state} value={o.status}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    style={editInputStyle}
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as TaskStatus)}
                    title="Choose a new status for this ticket"
                  >
                    {ALL_STATUSES.filter((s) => project.stages.includes(s) || s === task.status).map((s) => (
                      <option key={s} value={s}>
                        {STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                )}
                {nextStatus !== task.status && (
                  <button style={primaryButtonStyle} disabled={savingStatus} onClick={updateStatus} title="Save the new status">
                    {savingStatus ? 'Saving…' : 'Update'}
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 16 }}>
                <MiniInfoCard label="Organization" value={project.clientName} />
                <MiniInfoCard label="Owner" value={task.createdByName} />
              </div>
              {task.taskType !== 'CLIENT_CONCERN' && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button style={secondaryButtonStyle} onClick={startEdit} title="Edit this ticket">
                    Edit
                  </button>
                  {canDeleteTask(currentUser, task) && (
                    <button style={dangerButtonStyle} onClick={deleteTicket} disabled={deleting} title="Permanently delete this ticket">
                      {deleting ? 'Deleting…' : 'Delete'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {(copies.length > 0 || shareTargets.length > 0) && (
            <div style={sharedBarStyle}>
              {copies.length > 0 && (
                <>
                  <b>{[task.status, ...copies.map((c) => c.status)].every((s) => s === 'COMPLETED') ? 'Done in all projects' : 'Also in'}</b>
                  {copies.map((c) => (
                    <Link key={c.id} href={`/projects/${c.projectSlug}/tasks/${c.id}`} style={sprintChipStyle} title="Open this ticket in the linked project">
                      {c.projectName} · {c.ticketKey} · {STATUS_LABELS[c.status]}
                    </Link>
                  ))}
                  <span style={{ flexBasis: '100%', fontSize: 12, color: '#888' }}>
                    Title, description, type, priority, severity, deadline, comments and files are shared. Status, assignees and sprint are separate.
                  </span>
                </>
              )}
              {shareTargets.map((p) => (
                <button key={p.id} type="button" style={secondaryButtonStyle} disabled={sharing || editing} onClick={() => addToProject(p.id)} title={`Put this ticket on ${p.name} too`}>
                  + Add to {p.name}
                </button>
              ))}
            </div>
          )}

          <div style={tabBarStyle}>
            {TABS.filter((tab) => !(task.fromClient && tab === 'Sub tasks')).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                style={activeTab === tab ? tabActiveStyle : tabStyle}
                title={`View ${tab} tab`}
              >
                {tab}
                {tab === 'Discussion' && comments.length > 0 && <span style={tabBadgeStyle}>{comments.length}</span>}
                {tab === 'Development' && devLinks.length > 0 && <span style={tabBadgeStyle}>{devLinks.length}</span>}
                {tab === 'File' && attachments.length > 0 && <span style={tabBadgeStyle}>{attachments.length}</span>}
                {tab === 'Sub tasks' && subtasks.length > 0 && <span style={tabBadgeStyle}>{subtasks.length}</span>}
              </button>
            ))}
          </div>

          <div style={tabPanelStyle}>
            {activeTab === 'Description' && (
              <>
                <div style={metaGridStyle}>
                  <MetaField label="Type" value={TYPE_LABELS[task.taskType as TaskType] ?? task.taskType} />
                  {task.riskLevel && <MetaField label="Severity" value={task.riskLevel} />}
                  {task.deadline && <MetaField label="Deadline" value={fmt(task.deadline)} />}
                  {task.deployTarget && <MetaField label="Environment" value={DEPLOY_TARGET_LABELS[task.deployTarget as DeployTarget] ?? task.deployTarget} />}
                </div>
                <div style={descriptionBodyStyle}>
                  <div dangerouslySetInnerHTML={{ __html: renderDescriptionHtml(task.description) }} />
                  {task.rawDescription && (
                    <details style={{ marginTop: 10 }}>
                      <summary style={{ cursor: 'pointer', color: '#666', fontSize: 13 }}>Original reporter description</summary>
                      <p style={{ whiteSpace: 'pre-wrap', color: '#666' }}>{task.rawDescription}</p>
                    </details>
                  )}
                </div>
              </>
            )}

            {activeTab === 'Development' && <DevelopmentPanel links={devLinks} keyPrefix={project.keyPrefix} number={task.number} slug={project.slug} />}

            {activeTab === 'Sub tasks' && (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {subtasks.map((s) => (
                    <div key={s.id} style={subtaskCardStyle}>
                      <input
                        type="checkbox"
                        checked={s.status === 'COMPLETED'}
                        onChange={() => toggleSubtaskDone(s.id, s.status)}
                        style={{ marginTop: 3 }}
                        title="Mark done / not done"
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <Link
                          href={`/projects/${project.slug}/tasks/${s.id}`}
                          style={{
                            fontSize: 14,
                            fontWeight: 600,
                            color: s.status === 'COMPLETED' ? '#999' : COLORS.ink,
                            textDecoration: s.status === 'COMPLETED' ? 'line-through' : 'none',
                          }}
                          title={`View subtask: ${s.name}`}
                        >
                          {s.name}
                        </Link>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                          <StatusDot status={s.status} />
                          <span style={{ fontSize: 11, color: '#999' }}>{s.priority}</span>
                          <span style={{ fontSize: 11, color: '#999' }}>{TYPE_LABELS[s.taskType as TaskType] ?? s.taskType}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex' }}>
                        {s.assignees.slice(0, 3).map((name, i) => (
                          <span key={name} style={{ ...miniAvatarStyle, marginLeft: i === 0 ? 0 : -6 }} title={name}>
                            {initials(name)}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                  {subtasks.length === 0 && <p style={{ color: '#aaa', fontSize: 13, margin: 0 }}>No subtasks yet.</p>}
                </div>
                <div style={{ marginTop: 10 }}>
                  <Link
                    href={`/projects/${project.slug}/tasks/new?parentTaskId=${task.id}&status=${task.status}`}
                    style={secondaryButtonStyle}
                    title="Add a new subtask"
                  >
                    + Add subtask
                  </Link>
                </div>
              </>
            )}

            {activeTab === 'Assignees' && (
              <>
                <AssigneeDropdown users={users} selectedIds={quickAssigneeIds} onChange={setQuickAssigneeIds} />
                <div style={{ marginTop: 10 }}>
                  <button
                    style={primaryButtonStyle}
                    disabled={savingAssignees}
                    onClick={saveAssignees}
                    title="Save assignee changes"
                  >
                    {savingAssignees ? 'Saving…' : 'Save assignees'}
                  </button>
                </div>
              </>
            )}

            {activeTab === 'Status History' && (
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: 13, color: '#555', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <li>
                  Ticket opened by <strong style={{ color: COLORS.ink }}>{task.createdByName}</strong> on{' '}
                  <DateTime value={task.createdAt} />
                </li>
                {history.map((h) => (
                  <li key={h.id}>
                    Status changed {h.fromStatus ? `from ${STATUS_LABELS[h.fromStatus]} ` : ''}to{' '}
                    <strong style={{ color: COLORS.ink }}>{STATUS_LABELS[h.toStatus]}</strong> by{' '}
                    <strong style={{ color: COLORS.ink }}>{h.changedByName}</strong> on <DateTime value={h.changedAt} />
                    {h.note && <div style={{ color: '#888', marginTop: 2 }}>{h.note}</div>}
                  </li>
                ))}
                {history.length === 0 && <p style={{ color: '#aaa', fontSize: 13 }}>No status changes yet.</p>}
              </ul>
            )}

            {activeTab === 'Time Log' && (
              <>
                <div style={{ marginBottom: 10, padding: '10px 12px', borderRadius: 10, background: todayMinutes >= WORKDAY_MINUTES ? COLORS.mintTint : COLORS.cream, fontSize: 13 }}>
                  <b>Today: {todayMinutes} / {WORKDAY_MINUTES} min</b> across all your tickets ·{' '}
                  {todayMinutes >= WORKDAY_MINUTES ? 'your day is fully logged.' : `${WORKDAY_MINUTES - todayMinutes} min left to log.`}
                  <span style={{ display: 'block', height: 6, borderRadius: 3, background: '#efeef6', marginTop: 6, overflow: 'hidden' }}>
                    <span style={{ display: 'block', width: `${Math.min(100, (todayMinutes / WORKDAY_MINUTES) * 100)}%`, height: '100%', background: COLORS.mint }} />
                  </span>
                </div>
                {(() => {
                  // The same entries feed Project Report > Project time log and the Time Log page.
                  const ticketTotal = timeLogs.reduce((s, t) => s + t.minutes, 0);
                  const byPerson = new Map<string, number>();
                  for (const t of timeLogs) byPerson.set(t.userName, (byPerson.get(t.userName) ?? 0) + t.minutes);
                  const to = new Date();
                  const from = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 89);
                  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                  const params = new URLSearchParams({ project: project.id, assignee: currentUser.role === 'ADMIN' ? '' : currentUser.id, from: ymd(from), to: ymd(to) });
                  return (
                    <div style={{ marginBottom: 10, padding: '10px 12px', borderRadius: 10, border: `1px solid ${COLORS.border}`, fontSize: 13 }}>
                      <b>This ticket: {ticketTotal} min</b> ({Math.floor(ticketTotal / 60)}h {ticketTotal % 60}m) in {timeLogs.length} {timeLogs.length === 1 ? 'entry' : 'entries'}
                      {byPerson.size > 0 && <span style={{ color: '#666' }}> · {[...byPerson.entries()].map(([name, m]) => `${name} ${m}m`).join(' · ')}</span>}
                      <div style={{ marginTop: 4 }}>
                        <Link href={`/timelog?${params.toString()}`} style={{ color: COLORS.primaryDark, fontSize: 12 }} title="Open this project's entries in the Time Log report">
                          See it in the time log report →
                        </Link>
                      </div>
                    </div>
                  );
                })()}
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#999', marginBottom: 4 }}>History (past entries cannot be changed)</div>
                <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: 13, color: '#555' }}>
                  {timeLogs.map((t) => (
                    <li key={t.id} style={{ padding: '3px 0' }}>
                      <strong style={{ color: COLORS.ink }}>{t.userName}</strong> logged {t.minutes}m
                      {t.note ? ` — ${t.note}` : ''} · <DateTime value={t.loggedAt} />
                    </li>
                  ))}
                  {timeLogs.length === 0 && <p style={{ color: '#aaa', fontSize: 13 }}>No time logged yet.</p>}
                </ul>
                <form onSubmit={addTimeLog} style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <input
                    style={{ ...smallInputStyle, width: 90 }}
                    type="number"
                    min={1}
                    max={Math.max(1, WORKDAY_MINUTES - todayMinutes)}
                    disabled={todayMinutes >= WORKDAY_MINUTES}
                    value={logMinutes}
                    onChange={(e) => setLogMinutes(e.target.value)}
                    placeholder="Minutes"
                    title="How many minutes to log"
                  />
                  <input
                    style={smallInputStyle}
                    value={logNote}
                    onChange={(e) => setLogNote(e.target.value)}
                    placeholder="What did you work on? (optional)"
                  />
                  <button type="submit" style={secondaryButtonStyle} disabled={loggingTime || todayMinutes >= WORKDAY_MINUTES} title="Log this time entry for today">
                    Log time
                  </button>
                </form>
              </>
            )}

            {activeTab === 'Discussion' && (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {comments.map((c) => (
                    <div key={c.id} style={{ fontSize: 14 }}>
                      <div style={{ fontSize: 12, color: '#888' }}>
                        <strong style={{ color: COLORS.ink }}>{c.authorName}</strong> · <DateTime value={c.createdAt} />
                        {c.from && <> · from {c.from}</>}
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
                  <button type="submit" style={secondaryButtonStyle} disabled={postingComment} title="Post this comment">
                    Post
                  </button>
                </form>
              </>
            )}

            {activeTab === 'File' && (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {attachments.map((a) => (
                    <div key={a.id} style={attachmentRowStyle}>
                      {a.kind === 'IMAGE' && (
                        <a href={a.url} target="_blank" rel="noreferrer" title={`View full-size image: ${a.filename}`}>
                          <img src={a.url} alt={a.filename} style={{ maxWidth: 240, borderRadius: 6, display: 'block' }} />
                        </a>
                      )}
                      {a.kind === 'VIDEO' && <video controls src={a.url} style={{ maxWidth: 320, borderRadius: 6, display: 'block' }} />}
                      {(a.kind === 'AUDIO' || a.kind === 'VOICE') && <audio controls src={a.url} />}
                      {a.kind === 'FILE' && (
                        <a href={a.url} style={fileLinkStyle} title={`Download ${a.filename}`}>
                          {iconForKind(a.kind)} {a.filename} <span style={{ color: '#999' }}>({formatFileSize(a.sizeBytes)})</span>
                        </a>
                      )}
                      {a.kind !== 'FILE' && (
                        <span style={{ fontSize: 12, color: '#888' }}>
                          {a.filename} · {formatFileSize(a.sizeBytes)}
                        </span>
                      )}
                      {a.caption && <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>{a.caption}</div>}
                      {a.from && <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>Added in {a.from}</div>}
                    </div>
                  ))}
                  {attachments.length === 0 && <p style={{ color: '#aaa', fontSize: 13, margin: 0 }}>No files yet.</p>}
                </div>
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    style={secondaryButtonStyle}
                    disabled={uploadingAttachment}
                    onClick={() => attachmentInputRef.current?.click()}
                    title="Attach files to this ticket"
                  >
                    {uploadingAttachment ? 'Uploading…' : '+ Add files'}
                  </button>
                  <span style={{ marginLeft: 10, fontSize: 12, color: '#888' }}>or press Ctrl+V to paste a screenshot</span>
                  <input ref={attachmentInputRef} type="file" accept="*/*" multiple hidden onChange={(e) => uploadAttachments(e.target.files)} />
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
    </AppShell>
  );
}

function MiniInfoCard({ label, value }: { label: string; value: string }) {
  return (
    <div style={miniInfoCardStyle}>
      <div style={{ fontSize: 10, color: '#999', textTransform: 'uppercase', letterSpacing: 0.3 }}>{label}</div>
      <div style={{ fontSize: 12, color: COLORS.ink, fontWeight: 600, marginTop: 2 }}>{value}</div>
    </div>
  );
}

function MetaField({ label, value }: { label: string; value: string }) {
  return (
    <div style={metaFieldStyle}>
      <div style={{ fontSize: 10, color: '#999', textTransform: 'uppercase', letterSpacing: 0.3 }}>{label}</div>
      <div style={{ fontSize: 13, color: COLORS.ink, fontWeight: 600, marginTop: 3 }}>{value}</div>
    </div>
  );
}

const sectionStyle: CSSProperties = { marginTop: 20, paddingTop: 16, borderTop: `1px solid ${COLORS.border}` };

const backLinkStyle: CSSProperties = {
  display: 'inline-block',
  color: COLORS.primaryDark,
  fontSize: 13,
  fontWeight: 600,
  textDecoration: 'none',
  border: `1px solid ${COLORS.primary}`,
  borderRadius: 20,
  padding: '4px 14px',
  marginBottom: 12,
};

const detailHeaderStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-start',
  flexWrap: 'wrap',
  gap: 16,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  padding: 16,
};

const dateRowStyle: CSSProperties = { fontSize: 12, color: '#999' };

const sprintChipStyle: CSSProperties = {
  display: 'inline-block',
  marginTop: 8,
  marginLeft: 8,
  padding: '2px 10px',
  borderRadius: 10,
  background: '#f2f1ed',
  color: COLORS.ink,
  fontSize: 11,
  fontWeight: 600,
  textDecoration: 'none',
};

const priorityChipStyle: CSSProperties = {
  display: 'inline-block',
  marginTop: 8,
  padding: '2px 10px',
  borderRadius: 10,
  color: '#fff',
  fontSize: 10,
  fontWeight: 700,
};

const miniInfoCardStyle: CSSProperties = {
  border: `1px solid ${COLORS.border}`,
  borderRadius: 6,
  padding: '6px 12px',
  minWidth: 110,
};

const metaGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
  gap: 10,
  marginBottom: 20,
};

const metaFieldStyle: CSSProperties = {
  background: '#FAFAF8',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 6,
  padding: '8px 12px',
};

const descriptionBodyStyle: CSSProperties = {
  paddingTop: 16,
  borderTop: `1px solid ${COLORS.border}`,
  fontSize: 14,
  lineHeight: 1.6,
  color: COLORS.ink,
};

const sharedBarStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 8,
  margin: '0 0 14px',
  padding: '10px 12px',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  fontSize: 13,
  color: COLORS.ink,
};
const tabBarStyle: CSSProperties = {
  display: 'flex',
  gap: 4,
  flexWrap: 'wrap',
  marginTop: 16,
  borderBottom: `1px solid ${COLORS.border}`,
};

const tabStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '10px 14px',
  border: 'none',
  borderBottom: '2px solid transparent',
  background: 'none',
  color: '#666',
  cursor: 'pointer',
  fontSize: 13,
  fontWeight: 600,
};

const tabActiveStyle: CSSProperties = {
  ...tabStyle,
  color: COLORS.primaryDark,
  borderBottom: `2px solid ${COLORS.primary}`,
};

const tabBadgeStyle: CSSProperties = {
  background: COLORS.primary,
  color: '#fff',
  borderRadius: 10,
  fontSize: 10,
  padding: '1px 6px',
};

const tabPanelStyle: CSSProperties = {
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderTop: 'none',
  borderRadius: '0 0 8px 8px',
  padding: 18,
};
const secondaryButtonStyle: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 6,
  border: `1px solid ${COLORS.primary}`,
  background: '#fff',
  color: COLORS.primaryDark,
  cursor: 'pointer',
  textDecoration: 'none',
  display: 'inline-block',
};
const smallInputStyle: CSSProperties = {
  flex: 1,
  padding: '7px 10px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  font: 'inherit',
  fontSize: 13,
};
const presenceBannerStyle: CSSProperties = {
  color: '#92400E',
  background: '#FEF3C7',
  border: '1px solid #FDE68A',
  padding: '8px 12px',
  borderRadius: 6,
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
const primaryButtonStyle: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
};
const dangerButtonStyle: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 6,
  border: `1px solid ${COLORS.danger}`,
  background: '#fff',
  color: COLORS.danger,
  cursor: 'pointer',
};
const editLabelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#444' };
const editInputStyle: CSSProperties = {
  padding: '8px 10px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  font: 'inherit',
};
const attachmentRowStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  padding: '8px 10px',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 6,
  background: '#fafafa',
};
const fileLinkStyle: CSSProperties = {
  fontSize: 13,
  color: COLORS.ink,
  textDecoration: 'none',
};

const subtaskCardStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 8,
  padding: '8px 10px',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 6,
  background: '#fafafa',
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

const clientBannerStyle: CSSProperties = { background: '#E0F2FE', color: '#075985', border: '1px solid #BAE6FD', borderRadius: 12, padding: '10px 14px', fontSize: 13, marginBottom: 12, lineHeight: 1.5 };
