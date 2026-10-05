import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { RiskLevel, TaskPriority, TaskStatus, TaskType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { ALL_STATUSES, STATUS_LABELS } from '@/lib/statusFlow';
import { COLORS } from '@/lib/theme';
import { formatFileSize, iconForKind, kindForFile } from '@/lib/attachments';
import AppShell from '@/components/AppShell';
import RichTextEditor from '@/components/RichTextEditor';
import AssigneeDropdown from '@/components/AssigneeDropdown';
import { TASK_TYPES, TYPE_LABELS, isBugType } from '@/lib/taskTypes';
import type { DuplicateMatch } from '@/lib/duplicates';
import DateInput from '@/components/DateInput';

type UserOption = { id: string; name: string };
type SprintOption = { id: string; name: string };

type Props = {
  currentUser: { name: string; role: string };
  project: { slug: string; name: string };
  users: UserOption[];
  sprints: SprintOption[];
  initialStatus: TaskStatus;
  initialSprintId: string | null;
  parentTask: { id: string; name: string } | null;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const [users, sprints] = await Promise.all([
    prisma.user.findMany({
      where: { isActive: true, role: { not: 'CLIENT' } },
      orderBy: { name: 'asc' },
    }),
    prisma.sprint.findMany({ where: { projectId: project.id }, orderBy: { startDate: 'desc' }, select: { id: true, name: true } }),
  ]);

  const statusParam = context.query.status;
  const initialStatus: TaskStatus =
    typeof statusParam === 'string' && (ALL_STATUSES as string[]).includes(statusParam)
      ? (statusParam as TaskStatus)
      : 'BACKLOG';

  const parentTaskIdParam = context.query.parentTaskId;
  let parentTask: { id: string; name: string } | null = null;
  if (typeof parentTaskIdParam === 'string' && parentTaskIdParam) {
    const parent = await prisma.task.findFirst({ where: { id: parentTaskIdParam, projectId: project.id } });
    if (parent) parentTask = { id: parent.id, name: parent.name };
  }

  const sprintIdParam = context.query.sprintId;
  const initialSprintId =
    typeof sprintIdParam === 'string' && sprints.some((s) => s.id === sprintIdParam) ? sprintIdParam : null;

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name },
      users: users.map((u) => ({ id: u.id, name: u.name })),
      sprints,
      initialStatus,
      initialSprintId,
      parentTask,
    },
  };
};

const PRIORITIES: TaskPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const SEVERITIES: RiskLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export default function NewTicket({ currentUser, project, users, sprints, initialStatus, initialSprintId, parentTask }: Props) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [rawDescription, setRawDescription] = useState('');
  const [report, setReport] = useState('');
  const [reportResetKey, setReportResetKey] = useState(0);
  const [priority, setPriority] = useState<TaskPriority | ''>('');
  const [severity, setSeverity] = useState<RiskLevel | ''>('');
  const [taskType, setTaskType] = useState<TaskType>(initialSprintId ? 'STORY' : 'BUG_FIXES');
  const isBug = isBugType(taskType);
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [dismissedDupes, setDismissedDupes] = useState<string[]>([]);

  // Look for existing tickets describing the same bug while the reporter is still typing.
  useEffect(() => {
    if (!isBug || parentTask) {
      setDuplicates([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/projects/${project.slug}/duplicate-check`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: name, description: rawDescription }),
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled) setDuplicates(Array.isArray(data.matches) ? data.matches : []);
      } catch {
        // best-effort hint only; never get in the way of filing
      }
    }, 1200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [name, rawDescription, isBug, parentTask, project.slug]);

  const visibleDuplicates = duplicates.filter((d) => !dismissedDupes.includes(d.id));
  const [status, setStatus] = useState<TaskStatus>(initialStatus);
  const [sprintId, setSprintId] = useState(initialSprintId ?? '');
  const [deadline, setDeadline] = useState('');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTaskId, setCreatedTaskId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function addFiles(fileList: FileList | null) {
    if (!fileList) return;
    // Snapshot the files before touching the input's value — resetting `.value` clears
    // the live FileList in place, so reading it lazily inside setState would see nothing.
    const files = Array.from(fileList);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setPendingFiles((prev) => [...prev, ...files]);
  }

  function removeFile(index: number) {
    setPendingFiles((prev) => prev.filter((_, i) => i !== index));
  }

  async function generateReport() {
    if (!rawDescription.trim()) {
      setError('Enter the steps to reproduce first.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/generate-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: name, stepsToReproduce: rawDescription, taskType }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to generate report');
        return;
      }
      setName(data.title);
      setReport(String(data.report).replace(/\n/g, '<br>'));
      setReportResetKey((k) => k + 1);
      setPriority(data.priority);
      setSeverity(data.severity);
    } catch {
      setError('Network error');
    } finally {
      setGenerating(false);
    }
  }

  async function uploadAttachment(taskId: string, file: File) {
    const kind = kindForFile(file);
    const form = new FormData();
    form.append(kind, file, file.name);
    const res = await fetch(`/api/tasks/${taskId}/attachments`, { method: 'POST', body: form });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Failed to upload ${file.name}`);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Title is required.');
      return;
    }
    if (!rawDescription.trim()) {
      setError(isBug ? 'Steps to reproduce is required.' : 'Description is required.');
      return;
    }
    const strippedReport = report.replace(/<[^>]+>/g, '').trim();
    const description = strippedReport ? report : rawDescription.trim();
    if (!description.trim()) {
      setError('Description is required.');
      return;
    }
    if (isBug && !severity) {
      setError('Severity is required.');
      return;
    }
    if (!priority) {
      setError('Priority is required.');
      return;
    }
    if (!deadline) {
      setError('Deadline is required.');
      return;
    }
    if (assigneeIds.length === 0) {
      setError('At least one assignee is required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          rawDescription: rawDescription.trim() || undefined,
          priority,
          taskType,
          riskLevel: isBug ? severity : undefined,
          status,
          deadline: deadline || undefined,
          assigneeIds,
          parentTaskId: parentTask?.id,
          sprintId: sprintId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to create ticket');
        return;
      }
      setCreatedTaskId(data.id);

      if (pendingFiles.length > 0) {
        const results = await Promise.allSettled(pendingFiles.map((f) => uploadAttachment(data.id, f)));
        const failed = results.filter((r) => r.status === 'rejected').length;
        if (failed > 0) {
          setError(
            `Ticket created, but ${failed} attachment(s) failed to upload — open the ticket to retry.`
          );
          return;
        }
      }
      router.push(parentTask ? `/projects/${project.slug}/tasks/${parentTask.id}` : `/projects/${project.slug}/tasks/${data.id}`);
    } catch {
      setError('Network error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell currentUser={currentUser} project={project}>
    <div style={{ maxWidth: 760 }}>
      <Link
        href={parentTask ? `/projects/${project.slug}/tasks/${parentTask.id}` : `/projects/${project.slug}`}
        style={{ color: COLORS.primaryDark, fontSize: 13 }}
        title={parentTask ? `Back to ${parentTask.name}` : `Back to ${project.name}`}
      >
        ← {parentTask ? parentTask.name : project.name}
      </Link>
      <h1 style={{ color: COLORS.ink, marginTop: 4 }}>{parentTask ? 'New Subtask' : 'New Ticket'}</h1>
      <p style={{ color: '#888', fontSize: 13, marginTop: -8 }}>
        {parentTask && (
          <>
            Subtask of <strong>“{parentTask.name}”</strong> ·{' '}
          </>
        )}
        Will be created in: <strong>{STATUS_LABELS[status]}</strong>
      </p>

      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>
          {error}{' '}
          {createdTaskId && (
            <Link
              href={`/projects/${project.slug}/tasks/${createdTaskId}`}
              style={{ color: COLORS.danger, textDecoration: 'underline' }}
              title="View the created ticket"
            >
              View ticket
            </Link>
          )}
        </p>
      )}

      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <label style={labelStyle}>
          Title *
          <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} required />
        </label>

        <label style={labelStyle}>
          {isBug ? 'Steps to reproduce *' : 'Description *'}
          <textarea
            style={{ ...inputStyle, minHeight: 90 }}
            value={rawDescription}
            onChange={(e) => setRawDescription(e.target.value)}
            placeholder={isBug ? "List reproducible steps and the report will be generated once you click 'Generate' below." : 'What needs to be built or changed, and why?'}
            required
          />
        </label>

        {visibleDuplicates.length > 0 && (
          <div style={duplicateBoxStyle} role="status">
            <strong style={{ fontSize: 13, color: '#92400E' }}>
              This looks like ticket #{visibleDuplicates[0].number}. Check before you submit.
            </strong>
            {visibleDuplicates.map((d) => (
              <div key={d.id} style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', marginTop: 6, fontSize: 13 }}>
                <a href={`/projects/${project.slug}/tasks/${d.id}`} target="_blank" rel="noreferrer" style={{ color: COLORS.primaryDark, fontWeight: 600 }} title="Open this ticket in a new tab">
                  #{d.number} {d.name}
                </a>
                <span style={{ color: '#888', fontSize: 11 }}>
                  {STATUS_LABELS[d.status as TaskStatus] ?? d.status} · {d.confidence} match{d.source === 'keyword' ? ' (keywords)' : ''}
                </span>
                <span style={{ color: '#666', fontSize: 12, flexBasis: '100%' }}>{d.reason}</span>
                <button type="button" style={dismissLinkStyle} onClick={() => setDismissedDupes((prev) => [...prev, d.id])} title="This is a different bug">
                  Not a duplicate
                </button>
              </div>
            ))}
          </div>
        )}

        {isBug && <div>
          <button type="button" style={secondaryButtonStyle} disabled={generating} onClick={generateReport} title="Generate a report from the steps to reproduce">
            {generating ? 'Generating…' : 'Generate'}
          </button>
        </div>}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <label style={{ ...labelStyle, flex: 1, minWidth: 120 }}>
            Type *
            <select style={inputStyle} value={taskType} onChange={(e) => setTaskType(e.target.value as TaskType)} required title="Choose ticket type">
              {TASK_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          {isBug && <label style={{ ...labelStyle, flex: 1, minWidth: 120 }}>
            Severity *
            <select style={inputStyle} value={severity} onChange={(e) => setSeverity(e.target.value as RiskLevel)} required title="Choose severity">
              <option value="" disabled>
                Choose severity
              </option>
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>}
          <label style={{ ...labelStyle, flex: 1, minWidth: 120 }}>
            Priority *
            <select style={inputStyle} value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)} required title="Choose priority">
              <option value="" disabled>
                Choose priority
              </option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <label style={{ ...labelStyle, flex: 1, minWidth: 120 }}>
            Deadline *
            <DateInput
              style={inputStyle}
              value={deadline}
              onChange={setDeadline}
              required
              title="Set the deadline for this ticket"
            />
          </label>
          <label style={{ ...labelStyle, flex: 1, minWidth: 120 }}>
            Column *
            <select
              style={inputStyle}
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              required
              title="Choose which column this ticket starts in"
            >
              {ALL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </label>
          {sprints.length > 0 && (
            <label style={{ ...labelStyle, flex: 1, minWidth: 120 }}>
              Sprint
              <select style={inputStyle} value={sprintId} onChange={(e) => setSprintId(e.target.value)} title="Optionally assign this ticket to a sprint">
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

        <label style={labelStyle}>
          Description (editable — AI fills this in from your steps to reproduce) *
          <RichTextEditor
            initialValue={report}
            resetKey={reportResetKey}
            onChange={setReport}
            placeholder="Generate a report above, or type the description directly. Links you paste or type will be clickable."
            minHeight={160}
          />
        </label>

        <label style={labelStyle}>
          Assignees *
          <AssigneeDropdown users={users} selectedIds={assigneeIds} onChange={setAssigneeIds} />
        </label>

        <div style={labelStyle}>
          Proof / attachments — images, PDFs, video, audio, or any other file
          <div>
            <button type="button" style={secondaryButtonStyle} onClick={() => fileInputRef.current?.click()} title="Attach files to this ticket">
              + Add files
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="*/*"
              multiple
              hidden
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>
          {pendingFiles.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
              {pendingFiles.map((f, i) => (
                <div key={`${f.name}-${i}`} style={fileRowStyle}>
                  <span>{iconForKind(kindForFile(f))}</span>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                  <span style={{ color: '#999', fontSize: 12 }}>{formatFileSize(f.size)}</span>
                  <button type="button" style={removeFileButtonStyle} onClick={() => removeFile(i)} title={`Remove ${f.name}`}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <button
            type="submit"
            style={primaryButtonStyle}
            disabled={submitting}
            title={parentTask ? 'Create this subtask' : 'Create this ticket'}
          >
            {submitting ? 'Creating…' : parentTask ? 'Create Subtask' : 'Create Ticket'}
          </button>
        </div>
      </form>
    </div>
    </AppShell>
  );
}

const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#444' };
const inputStyle: CSSProperties = { padding: '8px 10px', borderRadius: 6, border: `1px solid ${COLORS.border}`, font: 'inherit' };
const primaryButtonStyle: CSSProperties = {
  padding: '10px 16px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
};
const secondaryButtonStyle: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 6,
  border: `1px solid ${COLORS.primary}`,
  background: '#fff',
  color: COLORS.primaryDark,
  cursor: 'pointer',
};
const fileRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '6px 10px',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 6,
  background: '#fafafa',
  fontSize: 13,
};
const removeFileButtonStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  color: COLORS.danger,
  cursor: 'pointer',
  fontSize: 16,
  lineHeight: 1,
  padding: '0 4px',
};

const duplicateBoxStyle: CSSProperties = {
  padding: '10px 14px',
  borderRadius: 8,
  background: '#FEF3C7',
  border: '1px solid #F59E0B',
};

const dismissLinkStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  color: '#92400E',
  cursor: 'pointer',
  fontSize: 12,
  textDecoration: 'underline',
  padding: 0,
};
