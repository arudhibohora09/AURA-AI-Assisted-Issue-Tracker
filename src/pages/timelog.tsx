import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import { STATUS_LABELS } from '@/lib/statusFlow';
import { canSeeAllTimeLogs, getTimeLogDetails, getTimeLogReport, parseTimeLogFilter, type TimeLogDetailRow } from '@/lib/timeLogReport';
import { formatMinutes, WORKDAY_MINUTES, type TimeLogReport } from '@/lib/timeLogTypes';
import AppShell from '@/components/AppShell';
import DateInput from '@/components/DateInput';

type Props = {
  currentUser: { id: string; name: string; role: string };
  filter: { project: string; assignee: string; from: string; to: string };
  projects: { id: string; name: string }[];
  people: { id: string; name: string }[];
  /** Administrators see everyone's time log; everybody else only their own. */
  seeAll: boolean;
  rows: TimeLogDetailRow[];
  total: number;
  timeLog: TimeLogReport['people'];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const f = parseTimeLogFilter(context.query);
  // Everyone sees only their own time log; administrators can also pick anyone ("Choose Option" = the whole team).
  const seeAll = canSeeAllTimeLogs(session.user.role);
  const assigneeGiven = typeof context.query.assignee === 'string';
  const userId = seeAll ? (assigneeGiven ? f.userId : session.user.id) : session.user.id;

  const [projects, people, details, report] = await Promise.all([
    prisma.project.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { isActive: true, role: { not: 'CLIENT' }, ...(seeAll ? {} : { id: session.user.id }) }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    f.valid ? getTimeLogDetails({ start: f.start, end: f.end, projectId: f.projectId, userId }) : Promise.resolve({ rows: [], total: 0 }),
    f.valid ? getTimeLogReport(f.start, f.end, f.projectId, userId) : Promise.resolve(null),
  ]);

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      filter: { project: f.projectId ?? '', assignee: userId ?? '', from: f.from, to: f.to },
      projects,
      people,
      seeAll,
      rows: details.rows,
      total: details.total,
      timeLog: report?.people ?? [],
    },
  };
};

export default function TimeLogDetails({ currentUser, filter, projects, people, seeAll, rows, total, timeLog }: Props) {
  const router = useRouter();
  const [project, setProject] = useState(filter.project);
  const [assignee, setAssignee] = useState(filter.assignee);
  const [from, setFrom] = useState(filter.from);
  const [to, setTo] = useState(filter.to);
  const [error, setError] = useState<string | null>(null);

  const query = (p = project, a = assignee, f = from, t = to) => {
    const params = new URLSearchParams();
    if (p) params.set('project', p);
    params.set('assignee', a);
    if (f) params.set('from', f);
    if (t) params.set('to', t);
    return params.toString();
  };

  function apply(e: FormEvent) {
    e.preventDefault();
    if (from && to && from > to) {
      setError('"From" date must be before "To" date.');
      return;
    }
    setError(null);
    router.push(`/timelog?${query()}`);
  }

  function reset() {
    setProject('');
    setAssignee(currentUser.id);
    setError(null);
    router.push('/timelog');
  }

  const singleDay = filter.from === filter.to;
  const person = people.find((p) => p.id === filter.assignee);

  return (
    <AppShell currentUser={currentUser}>
      <h1 style={{ color: COLORS.ink, margin: 0 }}>Time Log</h1>
      <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>
        {seeAll ? 'Everyone’s logged time, by ticket.' : 'Your own logged time, by ticket.'} A full day is {WORKDAY_MINUTES} minutes.
      </p>

      <form onSubmit={apply} style={filterRowStyle}>
        <label style={labelStyle}>
          Project
          <select style={inputStyle} value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">Choose Option</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label style={labelStyle}>
          Assignee
          <select style={inputStyle} value={assignee} onChange={(e) => setAssignee(e.target.value)} disabled={!seeAll} title={seeAll ? undefined : 'You can only see your own time log'}>
            {seeAll && <option value="">Choose Option</option>}
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.id === currentUser.id ? ' (me)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label style={labelStyle}>
          From
          <DateInput value={from} onChange={setFrom} style={inputStyle} title="First day" />
        </label>
        <label style={labelStyle}>
          To
          <DateInput value={to} onChange={setTo} style={inputStyle} title="Last day" />
        </label>
        <button type="submit" style={filterButton}>
          Filter
        </button>
        <button type="button" style={resetButton} onClick={reset}>
          Reset
        </button>
      </form>
      {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{error}</p>}

      <section style={{ background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 20, marginTop: 18 }}>
        <h2 style={{ margin: 0, fontSize: 16, color: COLORS.ink }}>Project time log</h2>
        <p style={{ color: '#4a4768', fontSize: 12, margin: '4px 0 0' }}>
          A full working day is {WORKDAY_MINUTES} minutes (8 hours). Each person&apos;s time logged on a day, across all projects, should add up to exactly {WORKDAY_MINUTES}:{' '}
          <b style={{ color: COLORS.mintText }}>Complete</b> = {WORKDAY_MINUTES}, <b style={{ color: '#8a5a00' }}>Under</b> = less still to log, <b style={{ color: COLORS.danger }}>Over</b> = more than a day.
        </p>
        <h3 style={{ fontSize: 13, color: COLORS.ink, margin: '16px 0 4px' }}>By person</h3>
        <div className="styled-scroll" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: `1px solid ${COLORS.border}` }}>
                {['Person', 'Days logged', 'Total', 'Avg / day', `Complete (${WORKDAY_MINUTES})`, 'Under', 'Over', 'Where the time went'].map((h) => (
                  <th key={h} style={summaryThStyle}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {timeLog.map((p) => (
                <tr key={p.userId} style={{ borderBottom: `1px solid ${COLORS.border}` }}>
                  <td style={{ ...summaryCellStyle, fontWeight: 700 }}>
                    <Link href={`/timelog?${query(project, p.userId, filter.from, filter.to)}`} style={{ color: COLORS.ink, textDecoration: 'none' }} title={`See ${p.userName}'s tickets`}>
                      {p.userName}
                    </Link>
                  </td>
                  <td style={summaryCellStyle}>{p.days}</td>
                  <td style={summaryCellStyle}>{formatMinutes(p.totalMinutes)}</td>
                  <td style={summaryCellStyle}>{formatMinutes(p.avgPerDay)}</td>
                  <td style={{ ...summaryCellStyle, color: COLORS.mintText, fontWeight: 700 }}>{p.complete}</td>
                  <td style={{ ...summaryCellStyle, color: '#8a5a00', fontWeight: 700 }}>{p.under}</td>
                  <td style={{ ...summaryCellStyle, color: p.over ? COLORS.danger : undefined, fontWeight: 700 }}>{p.over}</td>
                  <td style={{ ...summaryCellStyle, fontSize: 12, color: '#4a4768' }}>{p.byProject.slice(0, 4).map((b) => `${b.project} ${formatMinutes(b.minutes)}`).join(' · ')}</td>
                </tr>
              ))}
              {timeLog.length === 0 && (
                <tr>
                  <td style={summaryCellStyle} colSpan={8}>
                    No time was logged in this range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '18px 0 8px', flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 16, color: COLORS.ink, textDecoration: 'underline' }}>Time Log Details</h2>
        <a href={`/api/timelog/export?${query(filter.project, filter.assignee, filter.from, filter.to)}`} style={exportButton} title="Download this table as Excel">
          Export Report
        </a>
      </div>

      <div className="styled-scroll" style={{ overflowX: 'auto', background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ borderBottom: `1px solid ${COLORS.border}`, textAlign: 'left' }}>
              {['SN', 'Project', 'Task', 'TimeLog [Minutes]', 'Details', 'Status'].map((h) => (
                <th key={h} style={thStyle}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.taskId} style={{ borderBottom: `1px solid ${COLORS.border}` }}>
                <td style={cellStyle}>{i + 1}</td>
                <td style={cellStyle}>{r.projectName}</td>
                <td style={{ ...cellStyle, maxWidth: 380 }}>
                  <span style={{ color: '#999' }}>{r.taskKey}</span> {r.taskName}
                </td>
                <td style={{ ...cellStyle, fontWeight: 700 }}>{r.minutes}</td>
                <td style={cellStyle}>
                  <Link href={`/projects/${r.projectSlug}/tasks/${r.taskId}`} style={eyeStyle} title={`Open ${r.taskKey}`} aria-label={`Open ${r.taskKey}`}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  </Link>
                </td>
                <td style={{ ...cellStyle, textTransform: 'uppercase', color: '#4a4768', fontSize: 13 }}>{STATUS_LABELS[r.status as keyof typeof STATUS_LABELS] ?? r.status}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td style={cellStyle} colSpan={6}>
                  No time was logged for this selection.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div style={{ textAlign: 'right', padding: '12px 24px', fontWeight: 700, color: COLORS.ink }}>
          Total Time: {total}
          <span style={{ fontWeight: 400, color: '#4a4768', fontSize: 13 }}> min ({formatMinutes(total)})</span>
          {singleDay && person && (
            <div style={{ fontSize: 12, fontWeight: 600, color: total === WORKDAY_MINUTES ? COLORS.mintText : total > WORKDAY_MINUTES ? COLORS.danger : '#8a5a00' }}>
              {total === WORKDAY_MINUTES ? `${person.name}: full ${WORKDAY_MINUTES}-minute day` : total > WORKDAY_MINUTES ? `${person.name}: ${total - WORKDAY_MINUTES} min over the day` : `${person.name}: ${WORKDAY_MINUTES - total} min short of ${WORKDAY_MINUTES}`}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

const filterRowStyle: CSSProperties = { display: 'flex', alignItems: 'flex-end', gap: 14, flexWrap: 'wrap', marginTop: 18, padding: 14, background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16 };
const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: COLORS.ink, flex: '1 1 180px' };
const inputStyle: CSSProperties = { padding: '9px 12px', borderRadius: 10, border: `1px solid ${COLORS.border}`, font: 'inherit', fontSize: 13, background: '#fff', width: '100%' };
const filterButton: CSSProperties = { padding: '10px 22px', borderRadius: 8, border: 'none', background: '#F5B342', color: '#fff', fontWeight: 700, cursor: 'pointer' };
const resetButton: CSSProperties = { padding: '10px 22px', borderRadius: 8, border: 'none', background: '#6B7280', color: '#fff', fontWeight: 700, cursor: 'pointer' };
const exportButton: CSSProperties = { padding: '10px 22px', borderRadius: 999, border: '1px solid #F5B342', color: '#B45309', background: '#fff', fontWeight: 700, textDecoration: 'none', fontSize: 14 };
const thStyle: CSSProperties = { padding: '14px 16px', fontSize: 13, fontWeight: 700, color: COLORS.ink };
const cellStyle: CSSProperties = { padding: '14px 16px', verticalAlign: 'top', color: '#333' };
const eyeStyle: CSSProperties = { display: 'inline-grid', placeItems: 'center', width: 26, height: 26, borderRadius: 6, background: '#000' };
const summaryThStyle: CSSProperties = { padding: '8px 12px', fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#6c68a0', fontWeight: 700 };
const summaryCellStyle: CSSProperties = { padding: '12px', verticalAlign: 'middle' };
