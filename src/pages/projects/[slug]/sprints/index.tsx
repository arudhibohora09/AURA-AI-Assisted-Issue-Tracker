import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { canManageSprints, getProjectSprints, type SprintRow } from '@/lib/sprints';
import { getSprintDeadlineStatus } from '@/lib/sprintStatus';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';
import { useFormatDate } from '@/hooks/useCalendarMode';
import DateInput from '@/components/DateInput';

type Props = {
  currentUser: { name: string; role: string };
  project: { slug: string; name: string };
  sprints: SprintRow[];
  canManage: boolean;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const [sprints, canManage] = await Promise.all([
    getProjectSprints(project.id),
    canManageSprints(session.user.id, session.user.role, project.id),
  ]);

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name },
      sprints,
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
  if (status === 'due-soon') return `Ends in ${daysRemaining}d`;
  return `Ends in ${daysRemaining}d`;
}

export default function ProjectSprints({ currentUser, project, sprints: initialSprints, canManage }: Props) {
  const fmt = useFormatDate();
  const router = useRouter();
  const [sprints, setSprints] = useState(initialSprints);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [devDate, setDevDate] = useState('');
  const [qaDate, setQaDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);


  async function createSprint(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !startDate || !endDate) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/sprints`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), goal: goal.trim() || undefined, startDate, endDate, devSubmissionDate: devDate || undefined, qaHandoverDate: qaDate || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to create sprint');
        return;
      }
      router.push(`/projects/${project.slug}/sprints/${data.id}`);
    } catch {
      setError('Network error');
    } finally {
      setCreating(false);
    }
  }

  async function deleteSprint(sprint: SprintRow) {
    if (!window.confirm(`Delete "${sprint.name}"? Its tasks stay on the board, just unlinked from this sprint.`)) return;
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/sprints/${sprint.id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Failed to delete sprint');
        return;
      }
      setSprints((prev) => prev.filter((s) => s.id !== sprint.id));
    } catch {
      setError('Network error');
    }
  }

  return (
    <AppShell currentUser={currentUser} project={project}>
      <Link href="/sprints" style={{ color: COLORS.primaryDark, fontSize: 13 }} title="Back to Sprints">
        ← Sprints
      </Link>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <h1 style={{ color: COLORS.ink, marginTop: 4 }}>Sprints</h1>
        {canManage && (
          <button style={primaryButtonStyle} onClick={() => setShowForm((s) => !s)} title={showForm ? 'Cancel new sprint' : 'Plan a new sprint'}>
            {showForm ? 'Cancel' : '+ New Sprint'}
          </button>
        )}
      </div>
      <p style={{ color: '#888', fontSize: 13, marginTop: -8 }}>
        Time-boxed planning for {project.name} — stories, features, improvements and fixes alike. Plan a sprint, start it, then complete it to carry unfinished work forward.
      </p>

      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>{error}</p>
      )}

      {showForm && (
        <form onSubmit={createSprint} style={formStyle}>
          <label style={labelStyle}>
            Sprint name *
            <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} placeholder="Sprint 1" required />
          </label>
          <label style={labelStyle}>
            Goal (optional)
            <input style={inputStyle} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="What this sprint is for" />
          </label>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <label style={{ ...labelStyle, flex: '1 1 200px' }}>
              Start date *
              <DateInput style={inputStyle} value={startDate} onChange={setStartDate} required />
            </label>
            <label style={{ ...labelStyle, flex: '1 1 200px' }}>
              Final release date *
              <DateInput style={inputStyle} value={endDate} onChange={setEndDate} required />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <label style={{ ...labelStyle, flex: '1 1 200px' }}>
              Developer submission to QA *
              <DateInput style={inputStyle} value={devDate} onChange={setDevDate} required />
            </label>
            <label style={{ ...labelStyle, flex: '1 1 200px' }}>
              QA handover to department *
              <DateInput style={inputStyle} value={qaDate} onChange={setQaDate} required />
            </label>
          </div>
          <p style={{ fontSize: 12, color: '#888', margin: 0 }}>
            Developers hand over to QA, QA hands over to the department, and the sprint is released on the final date, which stays fixed once the sprint starts. Everyone concerned is alerted 5 days and 3 days before each date.
          </p>
          <div>
            <button type="submit" style={primaryButtonStyle} disabled={creating} title="Create this sprint">
              {creating ? 'Creating…' : 'Create sprint'}
            </button>
          </div>
        </form>
      )}

      <div style={gridStyle}>
        {sprints.map((sprint) => {
          const { status, daysRemaining } = getSprintDeadlineStatus(new Date(sprint.startDate), new Date(sprint.endDate));
          const badge = DEADLINE_STYLES[status];
          return (
            <div key={sprint.id} style={cardStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div>
                  <Link
                    href={`/projects/${project.slug}/sprints/${sprint.id}`}
                    style={{ color: COLORS.ink, fontWeight: 700, fontSize: 15, textDecoration: 'none' }}
                    title={`Open ${sprint.name}`}
                  >
                    {sprint.name}
                  </Link>
                  <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>
                    {fmt(sprint.startDate)} – {fmt(sprint.endDate)}
                  </div>
                </div>
                {sprint.status === 'ACTIVE' ? (
                  <span style={{ ...deadlineBadgeStyle, color: badge.color, background: badge.bg }} title="Live deadline status">
                    Active · {deadlineLabel(status, daysRemaining)}
                  </span>
                ) : (
                  <span style={{ ...deadlineBadgeStyle, color: sprint.status === 'COMPLETED' ? COLORS.mintText : '#666', background: sprint.status === 'COMPLETED' ? COLORS.mintTint : '#f2f1ed' }}>
                    {sprint.status === 'COMPLETED' ? 'Completed' : 'Planned'}
                  </span>
                )}
              </div>

              {sprint.goal && <p style={{ fontSize: 13, color: '#555', margin: '10px 0 0' }}>{sprint.goal}</p>}

              <div style={{ marginTop: 12 }}>
                <div style={progressTrackStyle}>
                  <div style={{ ...progressFillStyle, width: `${sprint.progress.percentComplete}%` }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#888', marginTop: 4 }}>
                  <span>
                    {sprint.progress.completed} of {sprint.progress.total} done ({sprint.progress.percentComplete}%)
                  </span>
                  <span>
                    {sprint.progress.inProgress} open
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                <span style={{ fontSize: 11, color: '#aaa' }}>Planned by {sprint.createdByName}</span>
                {canManage && (
                  <button style={deleteLinkStyle} onClick={() => deleteSprint(sprint)} title={`Delete ${sprint.name}`}>
                    Delete
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {sprints.length === 0 && !showForm && (
          <p style={{ color: '#aaa', fontSize: 13 }}>No sprints planned yet{canManage ? ' — start one above.' : '.'}</p>
        )}
      </div>
    </AppShell>
  );
}

const primaryButtonStyle: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
  fontSize: 13,
};

const formStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  marginTop: 16,
  padding: 16,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  maxWidth: 480,
};

const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#444' };
const inputStyle: CSSProperties = { padding: '8px 10px', borderRadius: 6, border: `1px solid ${COLORS.border}`, font: 'inherit' };

const gridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
  gap: 16,
  marginTop: 20,
};

const cardStyle: CSSProperties = {
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  padding: 16,
};

const deadlineBadgeStyle: CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  padding: '3px 8px',
  borderRadius: 10,
  whiteSpace: 'nowrap',
};

const progressTrackStyle: CSSProperties = {
  height: 8,
  borderRadius: 4,
  background: '#f2f1ed',
  overflow: 'hidden',
};

const progressFillStyle: CSSProperties = {
  height: '100%',
  background: COLORS.mint,
  borderRadius: 4,
  transition: 'width 200ms',
};

const deleteLinkStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  color: COLORS.danger,
  cursor: 'pointer',
  fontSize: 12,
  padding: 0,
};
