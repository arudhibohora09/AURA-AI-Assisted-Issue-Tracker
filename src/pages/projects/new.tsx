import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';
import DateInput from '@/components/DateInput';
import DateTimeInput from '@/components/DateTimeInput';
import { BOARD_COLUMNS, STAGE_PRESETS, STATUS_ACCENTS, STATUS_LABELS } from '@/lib/statusFlow';
import type { TaskStatus } from '@prisma/client';

type Props = {
  currentUser: { name: string; role: string };
  /** Who can be picked as project lead. */
  leadOptions: { id: string; name: string }[];
  defaultLeadId: string;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const people = await prisma.user.findMany({
    where: { isActive: true, role: { in: ['ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'QA'] } },
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  });
  const me = people.some((p) => p.id === session.user.id);

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      leadOptions: people,
      defaultLeadId: me ? session.user.id : (people[0]?.id ?? ''),
    },
  };
};

export default function NewProject({ currentUser, leadOptions, defaultLeadId }: Props) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [description, setDescription] = useState('');
  const [leadId, setLeadId] = useState(defaultLeadId);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [meetings, setMeetings] = useState<{ title: string; startsAt: string; endsAt: string }[]>([]);
  const [stages, setStages] = useState<TaskStatus[]>([...BOARD_COLUMNS]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (endDate < startDate) {
      setError('End date must be on or after the start date');
      return;
    }
    if (meetings.some((m) => !m.startsAt)) {
      setError('Set a date and time for every meeting, or remove it');
      return;
    }
    if (stages.length === 0) {
      setError('Pick at least one stage');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          clientName,
          leadId,
          description: description || undefined,
          stages,
          startDate,
          endDate,
          // datetime-local values carry no timezone; convert to an absolute instant here.
          meetings: meetings.map((m) => ({
            title: m.title,
            startsAt: new Date(m.startsAt).toISOString(),
            endsAt: m.endsAt ? new Date(m.endsAt).toISOString() : undefined,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to create project');
        return;
      }
      router.push(`/projects/${data.slug}`);
    } catch {
      setError('Network error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell currentUser={currentUser}>
      <div style={{ maxWidth: 720 }}>
        <Link href="/projects" style={{ color: COLORS.primaryDark, fontSize: 13 }} title="Back to all projects">
          ← All projects
        </Link>
        <h1 style={{ color: COLORS.ink, marginTop: 4 }}>New Project</h1>

        {error && (
          <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>
            {error}
          </p>
        )}

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={labelStyle}>
            Project / session name
            <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </label>
          <label style={labelStyle}>
            Client name
            <input style={inputStyle} value={clientName} onChange={(e) => setClientName(e.target.value)} required />
          </label>
          <label style={labelStyle}>
            Project lead
            <select style={inputStyle} value={leadId} onChange={(e) => setLeadId(e.target.value)} required>
              {leadOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: 'flex', gap: 12 }}>
            <label style={{ ...labelStyle, flex: 1 }}>
              Start date
              <DateInput style={inputStyle} value={startDate} onChange={setStartDate} required />
            </label>
            <label style={{ ...labelStyle, flex: 1 }}>
              End date
              <DateInput style={inputStyle} value={endDate} min={startDate || undefined} onChange={setEndDate} required />
            </label>
          </div>
          <label style={labelStyle}>
            Description (optional)
            <textarea
              style={{ ...inputStyle, minHeight: 80 }}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <fieldset style={{ border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: 12, margin: 0 }}>
            <legend style={{ fontSize: 13, color: '#444', padding: '0 6px' }}>Client meetings</legend>
            <p style={{ margin: '0 0 8px', fontSize: 12, color: '#666' }}>
              When you will meet the client. Everyone on the project is reminded before each meeting.
            </p>
            {meetings.map((m, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 6, marginBottom: 8, alignItems: 'end' }}>
                <label style={labelStyle}>
                  Title
                  <input style={inputStyle} value={m.title} placeholder="Client meetup" onChange={(e) => setMeetings((prev) => prev.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                </label>
                <label style={labelStyle}>
                  Starts
                  <DateTimeInput style={inputStyle} value={m.startsAt} required onChange={(v) => setMeetings((prev) => prev.map((x, j) => (j === i ? { ...x, startsAt: v } : x)))} />
                </label>
                <label style={labelStyle}>
                  Ends (optional)
                  <DateTimeInput style={inputStyle} value={m.endsAt} min={m.startsAt || undefined} onChange={(v) => setMeetings((prev) => prev.map((x, j) => (j === i ? { ...x, endsAt: v } : x)))} />
                </label>
                <button type="button" style={presetStyle} onClick={() => setMeetings((prev) => prev.filter((_, j) => j !== i))} title="Remove this meeting">
                  Remove
                </button>
              </div>
            ))}
            <button type="button" style={presetStyle} onClick={() => setMeetings((prev) => [...prev, { title: '', startsAt: '', endsAt: '' }])}>
              + Add meeting
            </button>
          </fieldset>
          <fieldset style={{ border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: 12, margin: 0 }}>
            <legend style={{ fontSize: 13, color: '#444', padding: '0 6px' }}>Stages for this project</legend>
            <p style={{ margin: '0 0 8px', fontSize: 12, color: '#666' }}>
              Choose which stages tickets move through. The board and status pickers will only use these.
            </p>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
              {STAGE_PRESETS.map((p) => (
                <button key={p.key} type="button" style={presetStyle} onClick={() => setStages([...p.stages])}>
                  {p.label}
                </button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 6 }}>
              {BOARD_COLUMNS.map((s) => (
                <label key={s} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={stages.includes(s)}
                    onChange={(e) => setStages((prev) => (e.target.checked ? [...prev, s] : prev.filter((x) => x !== s)))}
                  />
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: STATUS_ACCENTS[s] }} />
                  {STATUS_LABELS[s]}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <button type="submit" style={buttonStyle} disabled={submitting} title="Create this project">
              {submitting ? 'Creating…' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}

const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#444' };
const inputStyle: CSSProperties = { padding: '8px 10px', borderRadius: 6, border: `1px solid ${COLORS.border}`, font: 'inherit' };
const buttonStyle: CSSProperties = {
  padding: '10px 16px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
};
const presetStyle: CSSProperties = { padding: '5px 12px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', cursor: 'pointer', font: 'inherit', fontSize: 12 };
