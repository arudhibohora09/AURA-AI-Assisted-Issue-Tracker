import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import { summarizeTasks, type SprintProgress } from '@/lib/sprints';
import { getSprintDeadlineStatus } from '@/lib/sprintStatus';
import AppShell from '@/components/AppShell';
import DateInput from '@/components/DateInput';
import { useFormatDate, useFormatLongDate } from '@/hooks/useCalendarMode';
import { toIsoDay } from '@/lib/calendar';
import { normalizeStages } from '@/lib/statusFlow';
import type { TaskStatus } from '@prisma/client';
import SprintStagePicker, { defaultEndStage } from '@/components/SprintStagePicker';
import SprintGithubLink from '@/components/SprintGithubLink';

type Status = 'PLANNED' | 'ACTIVE' | 'COMPLETED';

type SprintCard = {
  id: string;
  name: string;
  status: Status;
  startDate: string;
  endDate: string;
  projectId: string;
  projectName: string;
  projectSlug: string;
  progress: SprintProgress;
};

type Props = {
  currentUser: { name: string; role: string };
  sprints: SprintCard[];
  projects: { id: string; name: string; slug: string; stages: TaskStatus[]; keyPrefix: string | null; githubRepo: string | null; canManage: boolean }[];
  todayDate: string;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const [sprints, projects, leads] = await Promise.all([
    prisma.sprint.findMany({
      orderBy: { startDate: 'desc' },
      include: {
        project: { select: { id: true, name: true, slug: true } },
        tasks: { where: { parentTaskId: null }, select: { status: true, storyPoints: true } },
      },
    }),
    prisma.project.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, slug: true, stages: true, keyPrefix: true, githubRepo: true } }),
    prisma.projectMember.findMany({ where: { userId: session.user.id, role: 'LEAD' }, select: { projectId: true } }),
  ]);
  // Same rule as canManageDevelopment: admins, project managers and the project's lead.
  const leadOf = new Set(leads.map((l) => l.projectId));
  const managesAll = session.user.role === 'ADMIN' || session.user.role === 'PROJECT_MANAGER';

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        stages: normalizeStages(p.stages),
        keyPrefix: p.keyPrefix,
        githubRepo: p.githubRepo,
        canManage: managesAll || leadOf.has(p.id),
      })),
      todayDate: toIsoDay(new Date()),
      sprints: sprints.map((s) => ({
        id: s.id,
        name: s.name,
        status: s.status,
        startDate: s.startDate.toISOString(),
        endDate: s.endDate.toISOString(),
        projectId: s.project.id,
        projectName: s.project.name,
        projectSlug: s.project.slug,
        progress: summarizeTasks(s.tasks, s.endStage),
      })),
    },
  };
};

type Filter = 'ALL' | Status;

function Ring({ value, label, color, track }: { value: string; label: string; color: string; track: string }) {
  const num = parseFloat(value);
  const pct = label === '% done' ? num : Math.min(100, (num / 14) * 100);
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: 'relative', width: 56, height: 56, flexShrink: 0 }}>
      <svg width={56} height={56} viewBox="0 0 56 56">
        <circle cx={28} cy={28} r={r} fill="none" stroke={track} strokeWidth={5} />
        <circle cx={28} cy={28} r={r} fill="none" stroke={color} strokeWidth={5} strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 28 28)" />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center', lineHeight: 1.05 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 14, color: COLORS.ink }}>{value}</div>
          <div style={{ fontSize: 8, color: '#4a4768' }}>{label}</div>
        </div>
      </div>
    </div>
  );
}

function Bar({ label, done, total, color }: { label: string; done: number; total: number; color: string }) {
  const pct = total > 0 ? (done / total) * 100 : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, color: '#4a4768' }}>
      <span style={{ width: 38 }}>{label}</span>
      <div style={{ flex: 1, height: 6, borderRadius: 3, background: COLORS.border, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color }} />
      </div>
      <b style={{ width: 52, textAlign: 'right', color: COLORS.ink }}>
        {done} / {total}
      </b>
    </div>
  );
}

export default function SprintsPage({ currentUser, sprints, projects, todayDate }: Props) {
  const fmt = useFormatDate();
  const fmtLong = useFormatLongDate();
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [projectId, setProjectId] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [newProjectId, setNewProjectId] = useState('');
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [startDate, setStartDate] = useState('');
  const [devDate, setDevDate] = useState('');
  const [qaDate, setQaDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [stages, setStages] = useState<TaskStatus[]>([]);
  const [endStage, setEndStage] = useState<TaskStatus | ''>('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function chooseProject(id: string) {
    setNewProjectId(id);
    const all = projects.find((p) => p.id === id)?.stages ?? [];
    setStages(all);
    setEndStage(defaultEndStage(all));
  }

  function openForm() {
    if (!newProjectId) chooseProject(projectId || projects[0]?.id || '');
    setShowForm((s) => !s);
  }

  async function createSprint(e: FormEvent) {
    e.preventDefault();
    const project = projects.find((p) => p.id === newProjectId);
    if (!project) {
      setError('Choose a project for this sprint');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/sprints`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), goal: goal.trim() || undefined, startDate, endDate, devSubmissionDate: devDate, qaHandoverDate: qaDate, stages, endStage }),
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

  const now = new Date();
  const byProject = sprints.filter((s) => !projectId || s.projectId === projectId);
  const count = (st: Status) => byProject.filter((s) => s.status === st).length;
  const active = sprints.filter((s) => s.status === 'ACTIVE');
  const planned = sprints.filter((s) => s.status === 'PLANNED');
  const completed = sprints.filter((s) => s.status === 'COMPLETED');
  const endingSoon = [...active].map((s) => ({ s, d: getSprintDeadlineStatus(new Date(s.startDate), new Date(s.endDate), now) })).sort((a, b) => a.d.daysRemaining - b.d.daysRemaining)[0];
  // A planned sprint whose start date has passed is overdue to start, not "next".
  const startOverdue = planned.filter((s) => getSprintDeadlineStatus(new Date(s.startDate), new Date(s.endDate), now).status !== 'not-started');
  const nextPlanned = [...planned].filter((s) => !startOverdue.includes(s)).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const carried = completed.reduce((n, s) => n + (s.progress.total - s.progress.completed), 0);

  const groups: { key: Status; title: string; dot: string }[] = [
    { key: 'ACTIVE', title: 'Active', dot: COLORS.primary },
    { key: 'PLANNED', title: 'Planned', dot: '#9d93ff' },
    { key: 'COMPLETED', title: 'Completed', dot: COLORS.mint },
  ];

  return (
    <AppShell currentUser={currentUser}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ color: COLORS.ink, margin: 0, fontSize: 36 }}>Sprint Plan</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>Every sprint across all projects · {fmtLong(todayDate)}</p>
        </div>
        <button type="button" onClick={openForm} style={{ ...newButtonStyle, border: 'none', cursor: 'pointer' }} title="Plan a new sprint for a project">
          {showForm ? 'Cancel' : '+ New sprint'}
        </button>
      </div>

      {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 8, marginTop: 12 }}>{error}</p>}

      {showForm && (
        <form onSubmit={createSprint} style={formStyle}>
          {projects.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: '#888' }}>
              Create a project first, then plan its sprints here.
            </p>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <label style={{ ...labelStyle, flex: '1 1 220px' }}>
                  Project *
                  <select style={inputStyle} value={newProjectId} onChange={(e) => chooseProject(e.target.value)} required>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ ...labelStyle, flex: '1 1 220px' }}>
                  Sprint name *
                  <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} placeholder="Sprint 1" required />
                </label>
              </div>
              <label style={labelStyle}>
                Goal (optional)
                <input style={inputStyle} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="What this sprint is for" />
              </label>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <label style={{ ...labelStyle, flex: '1 1 180px' }}>
                  Start date *
                  <DateInput style={inputStyle} value={startDate} onChange={setStartDate} required />
                </label>
                <label style={{ ...labelStyle, flex: '1 1 180px' }}>
                  Developer submission to QA *
                  <DateInput style={inputStyle} value={devDate} onChange={setDevDate} required />
                </label>
                <label style={{ ...labelStyle, flex: '1 1 180px' }}>
                  QA handover to department *
                  <DateInput style={inputStyle} value={qaDate} onChange={setQaDate} required />
                </label>
                <label style={{ ...labelStyle, flex: '1 1 180px' }}>
                  Final release date *
                  <DateInput style={inputStyle} value={endDate} onChange={setEndDate} required />
                </label>
              </div>
              <SprintStagePicker
                available={projects.find((p) => p.id === newProjectId)?.stages ?? []}
                stages={stages}
                endStage={endStage}
                onChange={(s, e) => {
                  setStages(s);
                  setEndStage(e);
                }}
              />
              {projects.find((p) => p.id === newProjectId) && <SprintGithubLink project={projects.find((p) => p.id === newProjectId)!} />}
              <p style={{ fontSize: 12, color: '#6c68a0', margin: 0 }}>
                The final release date stays fixed once the sprint starts. Everyone on the project is alerted 5 days and 3 days before each date.
              </p>
              <div>
                <button type="submit" disabled={creating} style={{ ...newButtonStyle, border: 'none', cursor: 'pointer' }} title="Create this sprint">
                  {creating ? 'Creating…' : 'Create sprint'}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      <div style={tilesStyle}>
        <div style={{ ...tileStyle, background: COLORS.primary, borderColor: COLORS.primary, color: '#fff', boxShadow: '0 14px 28px rgba(91,75,255,0.3)' }}>
          <div style={tileLabel}>Active now</div>
          <div style={tileValue}>{active.length}</div>
          <div style={{ fontSize: 12, fontWeight: 600 }}>
            {endingSoon ? `${endingSoon.s.projectName} ${endingSoon.d.daysRemaining <= 1 ? 'ends ' + (endingSoon.d.daysRemaining <= 0 ? 'today' : 'tomorrow') : 'ends in ' + endingSoon.d.daysRemaining + ' days'}` : 'No sprint running'}
          </div>
        </div>
        <div style={tileStyle}>
          <div style={tileLabel}>Planned</div>
          <div style={tileValue}>{planned.length}</div>
          <div style={tileNote}>{[nextPlanned ? `next one starts ${fmt(nextPlanned.startDate)}` : startOverdue.length === 0 ? 'nothing scheduled' : '', startOverdue.length > 0 ? `${startOverdue.length} past start date` : ''].filter(Boolean).join(' · ')}</div>
        </div>
        <div style={tileStyle}>
          <div style={tileLabel}>Completed</div>
          <div style={tileValue}>{completed.length}</div>
          <div style={tileNote}>{carried} unfinished item{carried === 1 ? '' : 's'} carried over</div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 18 }}>
        <div style={{ display: 'flex', gap: 6, background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 999, padding: 5, flexWrap: 'wrap' }}>
          {([['ALL', 'All', byProject.length], ['ACTIVE', 'Active', count('ACTIVE')], ['PLANNED', 'Planned', count('PLANNED')], ['COMPLETED', 'Completed', count('COMPLETED')]] as [Filter, string, number][]).map(([k, label, n]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} style={tabStyle(filter === k)}>
              {label} <span style={{ opacity: 0.7, marginLeft: 4 }}>{n}</span>
            </button>
          ))}
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#4a4768' }}>
          Project
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)} style={selectStyle}>
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {groups
        .filter((g) => filter === 'ALL' || filter === g.key)
        .map((g) => {
          const rows = byProject.filter((s) => s.status === g.key);
          if (rows.length === 0) return null;
          const accent = g.key === 'COMPLETED' ? COLORS.mint : g.key === 'PLANNED' ? '#b8b0ff' : COLORS.primary;
          return (
            <section key={g.key} style={{ marginTop: 24 }}>
              <h2 style={{ fontSize: 14, margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 8, color: COLORS.ink }}>
                <i style={{ width: 8, height: 8, borderRadius: '50%', background: g.dot, display: 'inline-block' }} />
                {g.title} <span style={{ color: '#6c68a0', fontFamily: 'var(--font-body)', fontWeight: 600 }}>{rows.length}</span>
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {rows.map((s) => {
                  const d = getSprintDeadlineStatus(new Date(s.startDate), new Date(s.endDate), now);
                  const percent = s.progress.percentComplete;
                  const left = g.key === 'COMPLETED' ? s.progress.total - s.progress.completed : 0;
                  const endsSoon = g.key === 'ACTIVE' && d.daysRemaining <= 1;
                  return (
                    <div key={s.id} style={{ ...rowStyle, borderLeft: `4px solid ${accent}` }}>
                      {g.key === 'COMPLETED' ? (
                        <Ring value={String(percent)} label="% done" color={COLORS.mint} track="#d9f5e8" />
                      ) : (
                        <Ring value={g.key === 'PLANNED' && d.status !== 'not-started' ? '!' : String(Math.max(0, d.daysRemaining))} label={g.key === 'PLANNED' && d.status !== 'not-started' ? 'not started' : g.key === 'ACTIVE' ? (d.daysRemaining === 1 ? 'day left' : 'days left') : 'days to go'} color={g.key === 'ACTIVE' ? COLORS.primary : '#b8b0ff'} track={COLORS.border} />
                      )}
                      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                        <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', color: COLORS.mintText, textTransform: 'uppercase' }}>{s.projectName}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '2px 0' }}>
                          <b style={{ fontSize: 15, color: COLORS.ink }}>{s.name}</b>
                          <span style={badgeStyle(g.key, endsSoon)}>
                            {g.key === 'ACTIVE' ? (endsSoon ? (d.daysRemaining <= 0 ? 'Ends today' : 'Ends tomorrow') : 'Active') : g.key === 'PLANNED' ? (d.status !== 'not-started' ? `Planned · start ${Math.max(1, Math.ceil((now.getTime() - new Date(s.startDate).getTime()) / 86400000))}d overdue` : 'Planned') : s.progress.total === 0 ? 'Completed · no items' : left === 0 ? 'Completed · all done' : `Completed · ${left} carried over`}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: '#4a4768' }}>
                          {fmt(s.startDate)} – {fmt(s.endDate)}
                        </div>
                      </div>
                      <div style={{ flex: '1 1 240px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <Bar label="Items" done={s.progress.completed} total={s.progress.total} color={g.key === 'COMPLETED' ? COLORS.mint : g.key === 'PLANNED' ? '#b8b0ff' : COLORS.primary} />
                      </div>
                      <Link href={`/projects/${s.projectSlug}/sprints/${s.id}`} style={openStyle}>
                        Open →
                      </Link>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      {byProject.length === 0 && <p style={{ color: '#888', fontSize: 14, marginTop: 24 }}>No sprints yet. Open a project to plan one.</p>}
    </AppShell>
  );
}

function tabStyle(on: boolean): CSSProperties {
  return { padding: '7px 16px', borderRadius: 999, border: 'none', background: on ? COLORS.primary : 'transparent', color: on ? '#fff' : COLORS.ink, fontWeight: 700, fontSize: 12, cursor: 'pointer', font: 'inherit' };
}

function badgeStyle(status: Status, dark: boolean): CSSProperties {
  const base: CSSProperties = { borderRadius: 999, padding: '2px 9px', fontSize: 10, fontWeight: 700 };
  if (dark) return { ...base, background: COLORS.ink, color: '#fff' };
  if (status === 'ACTIVE') return { ...base, background: COLORS.primary, color: '#fff' };
  if (status === 'PLANNED') return { ...base, background: '#ece9ff', color: COLORS.primary };
  return { ...base, background: COLORS.mintTint, color: COLORS.mintText };
}

const tilesStyle: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, marginTop: 20 };
const tileStyle: CSSProperties = { background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: '16px 18px', color: COLORS.ink };
const tileLabel: CSSProperties = { fontSize: 12, fontWeight: 600, opacity: 0.85 };
const tileValue: CSSProperties = { fontFamily: 'var(--font-heading)', fontSize: 36, fontWeight: 700, lineHeight: 1.15 };
const tileNote: CSSProperties = { fontSize: 12, color: '#4a4768' };
const rowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap', background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: '14px 18px' };
const openStyle: CSSProperties = { padding: '9px 18px', borderRadius: 999, border: `1.5px solid ${COLORS.ink}`, color: COLORS.ink, textDecoration: 'none', fontSize: 13, fontWeight: 700 };
const newButtonStyle: CSSProperties = { padding: '12px 22px', borderRadius: 999, background: COLORS.primary, color: '#fff', textDecoration: 'none', fontSize: 14, fontWeight: 700, boxShadow: '0 10px 24px rgba(91,75,255,0.35)' };
const formStyle: CSSProperties = { marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12, background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 22 };
const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#444' };
const inputStyle: CSSProperties = { padding: '10px 14px', borderRadius: 12, border: `1px solid ${COLORS.border}`, font: 'inherit' };
const selectStyle: CSSProperties = { padding: '9px 14px', borderRadius: 12, border: `1px solid ${COLORS.border}`, background: '#fff', font: 'inherit', fontSize: 13 };
