import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { TaskPriority, TaskType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';

type UserOption = { id: string; name: string };

type Props = {
  currentUser: { name: string; role: string };
  project: { slug: string; name: string };
  users: UserOption[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const users = await prisma.user.findMany({
    where: { isActive: true },
    orderBy: { name: 'asc' },
  });

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name },
      users: users.map((u) => ({ id: u.id, name: u.name })),
    },
  };
};

const PRIORITIES: TaskPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const TYPES: TaskType[] = ['FEATURE', 'BUG_FIXES', 'MISCELLANEOUS'];

export default function NewTicket({ currentUser, project, users }: Props) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [rawDescription, setRawDescription] = useState('');
  const [report, setReport] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('NORMAL');
  const [taskType, setTaskType] = useState<TaskType>('BUG_FIXES');
  const [deadline, setDeadline] = useState('');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleAssignee(id: string) {
    setAssigneeIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function generateReport() {
    if (!name.trim() || !rawDescription.trim()) {
      setError('Enter a title and description first.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/generate-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, rawDescription, taskType }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to generate report');
        return;
      }
      setReport(data.report);
    } catch {
      setError('Network error');
    } finally {
      setGenerating(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Title is required.');
      return;
    }
    const description = report.trim() || rawDescription.trim();
    if (!description) {
      setError('Description is required.');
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
          deadline: deadline || undefined,
          assigneeIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to create ticket');
        return;
      }
      router.push(`/projects/${project.slug}/tasks/${data.id}`);
    } catch {
      setError('Network error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell currentUser={currentUser}>
    <div style={{ maxWidth: 760 }}>
      <Link href={`/projects/${project.slug}`} style={{ color: COLORS.primaryDark, fontSize: 13 }}>
        ← {project.name}
      </Link>
      <h1 style={{ color: COLORS.ink, marginTop: 4 }}>New Ticket</h1>

      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>
          {error}
        </p>
      )}

      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <label style={labelStyle}>
          Title
          <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} required />
        </label>

        <div style={{ display: 'flex', gap: 12 }}>
          <label style={{ ...labelStyle, flex: 1 }}>
            Type
            <select style={inputStyle} value={taskType} onChange={(e) => setTaskType(e.target.value as TaskType)}>
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label style={{ ...labelStyle, flex: 1 }}>
            Priority
            <select style={inputStyle} value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <label style={{ ...labelStyle, flex: 1 }}>
            Deadline
            <input
              style={inputStyle}
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </label>
        </div>

        <label style={labelStyle}>
          Describe what you're seeing
          <textarea
            style={{ ...inputStyle, minHeight: 90 }}
            value={rawDescription}
            onChange={(e) => setRawDescription(e.target.value)}
            placeholder="e.g. login button does nothing on mobile Safari after the last deploy"
          />
        </label>

        <div>
          <button type="button" style={secondaryButtonStyle} disabled={generating} onClick={generateReport}>
            {generating ? 'Generating…' : 'Generate bug report with AI'}
          </button>
        </div>

        <label style={labelStyle}>
          AI-generated report (editable — this becomes the ticket description)
          <textarea
            style={{ ...inputStyle, minHeight: 160 }}
            value={report}
            onChange={(e) => setReport(e.target.value)}
            placeholder="Generate a report above, or type the description directly."
          />
        </label>

        <fieldset style={{ border: `1px solid ${COLORS.border}`, borderRadius: 6, padding: 12 }}>
          <legend style={{ fontSize: 13, color: '#666' }}>Assignees</legend>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {users.map((u) => (
              <label key={u.id} style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="checkbox"
                  checked={assigneeIds.includes(u.id)}
                  onChange={() => toggleAssignee(u.id)}
                />
                {u.name}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <button type="submit" style={primaryButtonStyle} disabled={submitting}>
            {submitting ? 'Creating…' : 'Create Ticket'}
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
