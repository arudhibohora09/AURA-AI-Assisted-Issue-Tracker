import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import type { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { canManageSprints } from '@/lib/sprints';
import { normalizeStages } from '@/lib/statusFlow';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';
import DateInput from '@/components/DateInput';
import SprintStagePicker, { defaultEndStage } from '@/components/SprintStagePicker';
import SprintGithubLink from '@/components/SprintGithubLink';
import { canManageDevelopment } from '@/lib/devAccess';

type Props = {
  currentUser: { name: string; role: string };
  project: { slug: string; name: string; stages: TaskStatus[]; keyPrefix: string | null; githubRepo: string | null; canManage: boolean };
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  if (!(await canManageSprints(session.user.id, session.user.role, project.id))) {
    return { redirect: { destination: `/projects/${project.slug}/sprints`, permanent: false } };
  }

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: {
        slug: project.slug,
        name: project.name,
        stages: normalizeStages(project.stages),
        keyPrefix: project.keyPrefix,
        githubRepo: project.githubRepo,
        canManage: await canManageDevelopment(session.user, project.id),
      },
    },
  };
};

export default function NewSprint({ currentUser, project }: Props) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [devDate, setDevDate] = useState('');
  const [qaDate, setQaDate] = useState('');
  const [stages, setStages] = useState<TaskStatus[]>(project.stages);
  const [endStage, setEndStage] = useState<TaskStatus | ''>(defaultEndStage(project.stages));
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/sprints`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          goal: goal.trim() || undefined,
          startDate,
          endDate,
          devSubmissionDate: devDate,
          qaHandoverDate: qaDate,
          stages,
          endStage,
        }),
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

  return (
    <AppShell currentUser={currentUser} project={project}>
      <div style={{ maxWidth: 640 }}>
        <Link href={`/projects/${project.slug}/sprints`} style={{ color: COLORS.primaryDark, fontSize: 13 }} title="Back to sprints">
          ← Sprints
        </Link>
        <h1 style={{ color: COLORS.ink, marginTop: 4 }}>New Sprint</h1>
        <p style={{ color: '#888', fontSize: 13, marginTop: -8 }}>Plan a time-boxed sprint for {project.name} and choose the stages it runs through and how it ends.</p>

        {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>{error}</p>}

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={labelStyle}>
            Sprint name *
            <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} placeholder="Sprint 1" required autoFocus />
          </label>
          <label style={labelStyle}>
            Goal (optional)
            <input style={inputStyle} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="What this sprint is for" />
          </label>
          <div style={rowStyle}>
            <label style={{ ...labelStyle, flex: '1 1 200px' }}>
              Start date *
              <DateInput style={inputStyle} value={startDate} onChange={setStartDate} required />
            </label>
            <label style={{ ...labelStyle, flex: '1 1 200px' }}>
              Final release date *
              <DateInput style={inputStyle} value={endDate} onChange={setEndDate} required />
            </label>
          </div>
          <div style={rowStyle}>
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
            Developers hand over to QA, QA hands over to the department, and the sprint is released on the final date. Everyone concerned is alerted 5 days and 3 days before each date.
          </p>

          <SprintStagePicker
            available={project.stages}
            stages={stages}
            endStage={endStage}
            onChange={(s, e) => {
              setStages(s);
              setEndStage(e);
            }}
          />

          <SprintGithubLink project={project} />

          <div>
            <button type="submit" style={buttonStyle} disabled={creating} title="Create this sprint">
              {creating ? 'Creating…' : 'Create sprint'}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}

const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#444' };
const inputStyle: CSSProperties = { padding: '8px 10px', borderRadius: 6, border: `1px solid ${COLORS.border}`, font: 'inherit' };
const rowStyle: CSSProperties = { display: 'flex', gap: 12, flexWrap: 'wrap' };
const buttonStyle: CSSProperties = { padding: '10px 16px', borderRadius: 6, border: 'none', background: COLORS.primary, color: '#fff', cursor: 'pointer' };
