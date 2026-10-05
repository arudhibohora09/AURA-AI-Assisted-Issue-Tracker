import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import { getProjectAnalyticsData, type ProjectAnalyticsRow } from '@/lib/projectAnalytics';
import { computeTaskStatusDates } from '@/lib/taskStatusDates';
import { TYPE_LABELS, isBugType, type WorkItemType } from '@/lib/taskTypes';
import AppShell from '@/components/AppShell';
import DateInput from '@/components/DateInput';
import { useFormatDate } from '@/hooks/useCalendarMode';

type ReportRow = {
  id: string;
  name: string;
  slug: string;
  clientName: string;
  createdAt: string;
  taskCount: number;
  completedCount: number;
};

type QaRow = { id: string; name: string; verified: number; firstTimePct: number | null; reverted: number; avgDays: number | null };

type Props = {
  currentUser: { name: string; role: string };
  from: string;
  to: string;
  projectId: string;
  projectOptions: { id: string; name: string }[];
  rows: ReportRow[];
  projectAnalytics: ProjectAnalyticsRow[];
  kpis: { tickets: number; completed: number; open: number; reverted: number; clientConcerns: number; avgResolutionDays: number | null };
  groups: { notStarted: number; inFlight: number; completed: number; reverted: number };
  byType: { type: string; avgDays: number }[];
  bugs: { logged: number; fixed: number; open: number; fromClient: number; byPriority: { label: string; fixed: number; open: number }[] };
  qa: QaRow[];
};

const NOT_STARTED = new Set(['BACKLOG', 'TASK_BREAKDOWN', 'TODO']);

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const from = typeof context.query.from === 'string' ? context.query.from : '';
  const to = typeof context.query.to === 'string' ? context.query.to : '';
  const projectId = typeof context.query.project === 'string' ? context.query.project : '';

  const created: { gte?: Date; lte?: Date } = {};
  if (from) created.gte = new Date(`${from}T00:00:00`);
  if (to) created.lte = new Date(`${to}T23:59:59`);
  const hasRange = Boolean(from || to);

  const [projects, allProjects, tasks, { projectAnalytics }] = await Promise.all([
    prisma.project.findMany({
      where: { ...(projectId ? { id: projectId } : {}), ...(hasRange ? { createdAt: created } : {}) },
      orderBy: { createdAt: 'desc' },
      include: { tasks: { where: { parentTaskId: null }, select: { status: true } } },
    }),
    prisma.project.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.task.findMany({
      where: { parentTaskId: null, ...(projectId ? { projectId } : {}), ...(hasRange ? { createdAt: created } : {}) },
      select: {
        id: true,
        status: true,
        taskType: true,
        priority: true,
        createdAt: true,
        createdBy: { select: { role: true } },
        statusEvents: { select: { fromStatus: true, toStatus: true, changedAt: true, changedBy: { select: { id: true, name: true, role: true } } } },
      },
    }),
    getProjectAnalyticsData(),
  ]);

  const DAY = 86_400_000;
  const groups = { notStarted: 0, inFlight: 0, completed: 0, reverted: 0 };
  const typeSums = new Map<string, { sum: number; n: number }>();
  const bugs = { logged: 0, fixed: 0, open: 0, fromClient: 0 };
  const prio = new Map<string, { fixed: number; open: number }>([
    ['High', { fixed: 0, open: 0 }],
    ['Medium', { fixed: 0, open: 0 }],
    ['Low', { fixed: 0, open: 0 }],
  ]);
  const qaMap = new Map<string, { name: string; verified: Set<string>; revertedTasks: Set<string>; reverted: number; qaMs: number; qaN: number }>();
  let clientConcerns = 0;
  let resolutionSum = 0;
  let resolutionN = 0;

  for (const t of tasks) {
    if (t.status === 'COMPLETED') groups.completed++;
    else if (t.status === 'REVERTED') groups.reverted++;
    else if (NOT_STARTED.has(t.status)) groups.notStarted++;
    else groups.inFlight++;

    const dates = computeTaskStatusDates(t.statusEvents);
    if (dates.completedAt) {
      const days = (dates.completedAt.getTime() - t.createdAt.getTime()) / DAY;
      const e = typeSums.get(t.taskType) ?? { sum: 0, n: 0 };
      e.sum += days;
      e.n++;
      typeSums.set(t.taskType, e);
      resolutionSum += days;
      resolutionN++;
    }
    if (t.taskType === 'CLIENT_CONCERN') clientConcerns++;

    if (isBugType(t.taskType)) {
      bugs.logged++;
      const fixed = t.status === 'COMPLETED';
      if (fixed) bugs.fixed++;
      else bugs.open++;
      if (t.createdBy?.role === 'CLIENT' || t.taskType === 'CLIENT_CONCERN') bugs.fromClient++;
      const key = t.priority === 'HIGH' || t.priority === 'URGENT' ? 'High' : t.priority === 'NORMAL' ? 'Medium' : 'Low';
      const p = prio.get(key)!;
      if (fixed) p.fixed++;
      else p.open++;
    }

    const sorted = [...t.statusEvents].sort((a, b) => a.changedAt.getTime() - b.changedAt.getTime());
    const everReverted = sorted.some((e) => e.toStatus === 'REVERTED');
    sorted.forEach((e, i) => {
      if (e.changedBy.role !== 'QA') return;
      const q = qaMap.get(e.changedBy.id) ?? { name: e.changedBy.name, verified: new Set<string>(), revertedTasks: new Set<string>(), reverted: 0, qaMs: 0, qaN: 0 };
      if (e.toStatus === 'VERIFICATION' || e.toStatus === 'COMPLETED') q.verified.add(t.id);
      if (e.toStatus === 'REVERTED') {
        q.reverted++;
        q.revertedTasks.add(t.id);
      }
      if (e.fromStatus === 'QA_TESTING') {
        const entered = [...sorted.slice(0, i)].reverse().find((x) => x.toStatus === 'QA_TESTING');
        if (entered) {
          q.qaMs += e.changedAt.getTime() - entered.changedAt.getTime();
          q.qaN++;
        }
      }
      qaMap.set(e.changedBy.id, q);
      void everReverted;
    });
  }

  // Passed first time = verified tickets that were never sent back.
  const everRevertedIds = new Set(tasks.filter((t) => t.statusEvents.some((e) => e.toStatus === 'REVERTED')).map((t) => t.id));
  const qa: QaRow[] = [...qaMap.entries()]
    .map(([id, q]) => {
      const verified = q.verified.size;
      const clean = [...q.verified].filter((tid) => !everRevertedIds.has(tid)).length;
      return { id, name: q.name, verified, firstTimePct: verified ? Math.round((clean / verified) * 100) : null, reverted: q.reverted, avgDays: q.qaN ? q.qaMs / q.qaN / DAY : null };
    })
    .sort((a, b) => b.verified - a.verified);

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      from,
      to,
      projectId,
      projectOptions: allProjects,
      rows: projects.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        clientName: p.clientName,
        createdAt: p.createdAt.toISOString(),
        taskCount: p.tasks.length,
        completedCount: p.tasks.filter((t) => t.status === 'COMPLETED').length,
      })),
      projectAnalytics: projectId ? projectAnalytics.filter((p) => p.id === projectId) : projectAnalytics,
      kpis: {
        tickets: tasks.length,
        completed: groups.completed,
        open: tasks.length - groups.completed,
        reverted: groups.reverted,
        clientConcerns,
        avgResolutionDays: resolutionN ? resolutionSum / resolutionN : null,
      },
      groups,
      byType: [...typeSums.entries()].map(([type, v]) => ({ type, avgDays: v.sum / v.n })).sort((a, b) => a.avgDays - b.avgDays),
      bugs: { ...bugs, byPriority: [...prio.entries()].map(([label, v]) => ({ label, ...v })) },
      qa,
    },
  };
};

export default function Reports({ currentUser, from: initialFrom, to: initialTo, projectId: initialProject, projectOptions, rows, projectAnalytics, kpis, groups, byType, bugs, qa }: Props) {
  const router = useRouter();
  const fmt = useFormatDate();
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [project, setProject] = useState(initialProject);
  const [dateError, setDateError] = useState<string | null>(null);

  function go(f: string, t: string, p: string) {
    const params = new URLSearchParams();
    if (f) params.set('from', f);
    if (t) params.set('to', t);
    if (p) params.set('project', p);
    router.push(`/reports${params.toString() ? `?${params.toString()}` : ''}`);
  }

  function applyFilter(e: FormEvent) {
    e.preventDefault();
    if (from && to && from > to) {
      setDateError('"From" date must be before "To" date.');
      return;
    }
    setDateError(null);
    go(from, to, project);
  }

  function clearFilter() {
    setFrom('');
    setTo('');
    setProject('');
    setDateError(null);
    router.push('/reports');
  }

  const pct = (n: number) => (kpis.tickets ? Math.round((n / kpis.tickets) * 100) : 0);
  const maxType = Math.max(1, ...byType.map((b) => b.avgDays));
  const projectName = projectOptions.find((p) => p.id === project)?.name;
  const exportHref = `/api/reports/analytics-export`;

  return (
    <AppShell currentUser={currentUser}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ color: COLORS.ink, margin: 0, fontSize: 36 }}>Project Report</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>
            {projectName ?? `${projectOptions.length} projects`}
            {(initialFrom || initialTo) && ` · ${initialFrom ? fmt(initialFrom) : 'start'} – ${initialTo ? fmt(initialTo) : 'today'}`}
          </p>
        </div>
        <a href={exportHref} style={exportStyle} title="Download analytics as an Excel file">
          Export to Excel
        </a>
      </div>

      <form onSubmit={applyFilter} style={filterRowStyle}>
        <label style={{ ...filterLabelStyle, flex: '1 1 200px' }}>
          Project
          <select style={{ ...dateInputStyle, width: '100%' }} value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">All projects</option>
            {projectOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label style={filterLabelStyle}>
          From
          <DateInput value={from} onChange={setFrom} style={dateInputStyle} title="Start date for the report range" />
        </label>
        <label style={filterLabelStyle}>
          To
          <DateInput value={to} onChange={setTo} style={dateInputStyle} title="End date for the report range" />
        </label>
        <button type="submit" style={applyButtonStyle} title="Apply the filter">
          Apply
        </button>
        {(initialFrom || initialTo || initialProject) && (
          <button type="button" style={clearButtonStyle} onClick={clearFilter} title="Clear the filter">
            Clear
          </button>
        )}
      </form>
      {dateError && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{dateError}</p>}

      <div style={tilesStyle}>
        <Tile label="Tickets" value={kpis.tickets} note={`across ${project ? 1 : projectOptions.length} project${project || projectOptions.length === 1 ? '' : 's'}`} />
        <Tile label="Completed" value={kpis.completed} note={`${pct(kpis.completed)}% of tickets`} bg={COLORS.mint} />
        <Tile label="Open" value={kpis.open} note="not yet completed" />
        <Tile label="Reverted" value={kpis.reverted} note="sent back by QA" valueColor="#8a5a00" />
        <Tile label="Client concerns" value={kpis.clientConcerns} note="raised in the portal" valueColor="#BE185D" />
        <Tile label="Avg resolution" value={kpis.avgResolutionDays !== null ? `${kpis.avgResolutionDays.toFixed(1)}d` : '—'} note="report → Completed" bg={COLORS.ink} valueColor="#9d93ff" light />
      </div>

      <section style={panelStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <h2 style={h2Style}>Where tickets are now</h2>
          <span style={{ fontSize: 12, color: '#4a4768' }}>{kpis.tickets} tickets</span>
        </div>
        <div style={{ display: 'flex', height: 18, borderRadius: 9, overflow: 'hidden', background: COLORS.border, marginTop: 12 }}>
          {[
            [groups.notStarted, '#cfcbea'],
            [groups.inFlight, COLORS.primary],
            [groups.completed, COLORS.mint],
            [groups.reverted, '#F5B342'],
          ].map(([n, c], i) => (
            <div key={i} style={{ width: `${kpis.tickets ? ((n as number) / kpis.tickets) * 100 : 0}%`, background: c as string }} />
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginTop: 14 }}>
          {[
            ['Not started', groups.notStarted, '#cfcbea'],
            ['In flight', groups.inFlight, COLORS.primary],
            ['Completed', groups.completed, COLORS.mint],
            ['Reverted', groups.reverted, '#F5B342'],
          ].map(([label, n, c]) => (
            <div key={label as string} style={legendStyle}>
              <i style={{ width: 12, height: 12, borderRadius: 3, background: c as string, display: 'inline-block' }} />
              <div>
                <div style={{ fontSize: 11, color: '#4a4768' }}>{label}</div>
                <b style={{ fontSize: 14 }}>{n}</b> <span style={{ fontSize: 11, color: '#4a4768' }}>· {pct(n as number)}%</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16, marginTop: 16 }}>
        <section style={{ ...panelStyle, marginTop: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <h2 style={h2Style}>Resolution time by type</h2>
            <span style={{ fontSize: 11, color: '#4a4768' }}>average days, created → Completed</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
            {byType.map((b) => (
              <div key={b.type} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 110, fontSize: 12, fontWeight: 600 }}>{TYPE_LABELS[b.type as WorkItemType] ?? b.type}</span>
                <div style={{ flex: 1, height: 12, borderRadius: 6, background: '#efeef6' }}>
                  <div style={{ width: `${(b.avgDays / maxType) * 100}%`, height: '100%', borderRadius: 6, background: isBugType(b.type) ? COLORS.mint : COLORS.primary }} />
                </div>
                <b style={{ width: 50, textAlign: 'right', fontSize: 13 }}>{b.avgDays.toFixed(1)}d</b>
              </div>
            ))}
            {byType.length === 0 && <p style={{ fontSize: 13, color: '#888', margin: 0 }}>No completed tickets in this range yet.</p>}
          </div>
        </section>

        <section style={{ ...panelStyle, marginTop: 0 }}>
          <h2 style={h2Style}>Bug counts</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginTop: 12 }}>
            <div style={{ ...miniStyle, background: COLORS.cream }}>
              <span>Logged</span>
              <b>{bugs.logged}</b>
            </div>
            <div style={{ ...miniStyle, background: COLORS.mintTint, color: COLORS.mintText }}>
              <span>Fixed</span>
              <b>{bugs.fixed}</b>
            </div>
            <div style={{ ...miniStyle, background: '#fff1dc', color: '#8a5a00' }}>
              <span>Still open</span>
              <b>{bugs.open}</b>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
            {bugs.byPriority.map((p) => {
              const total = p.fixed + p.open;
              return (
                <div key={p.label} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
                  <span style={{ width: 110 }}>{p.label} priority</span>
                  <div style={{ flex: 1, display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: '#efeef6' }}>
                    <div style={{ width: `${bugs.logged ? (p.fixed / bugs.logged) * 100 : 0}%`, background: COLORS.mint }} />
                    <div style={{ width: `${bugs.logged ? (p.open / bugs.logged) * 100 : 0}%`, background: '#F5B342' }} />
                  </div>
                  <b style={{ width: 24, textAlign: 'right' }}>{total}</b>
                </div>
              );
            })}
          </div>
          <div style={calloutStyle}>
            <span style={{ color: COLORS.mint }}>✦</span> {bugs.fromClient} of {bugs.logged} bugs were raised by the client in the Business Portal.
          </div>
        </section>
      </div>

      <section style={panelStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <h2 style={h2Style}>QA performance</h2>
          <span style={{ fontSize: 11, color: '#4a4768' }}>who verified what, and how often it came back</span>
        </div>
        <div className="styled-scroll" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, marginTop: 10 }}>
            <thead>
              <tr style={headRowStyle}>
                <th style={thStyle}>QA</th>
                <th style={thStyle}>Verified</th>
                <th style={thStyle}>Passed first time</th>
                <th style={thStyle}>Reverted</th>
                <th style={thStyle}>Avg time in QA</th>
              </tr>
            </thead>
            <tbody>
              {qa.map((q) => (
                <tr key={q.id} style={{ borderBottom: `1px solid ${COLORS.border}` }}>
                  <td style={cellStyle}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 700 }}>
                      <i style={initialsStyle}>{q.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</i>
                      {q.name}
                    </span>
                  </td>
                  <td style={{ ...cellStyle, fontWeight: 700 }}>{q.verified}</td>
                  <td style={cellStyle}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, width: 170 }}>
                      <span style={{ flex: 1, height: 6, borderRadius: 3, background: '#efeef6', overflow: 'hidden' }}>
                        <span style={{ display: 'block', width: `${q.firstTimePct ?? 0}%`, height: '100%', background: COLORS.mint }} />
                      </span>
                      <b>{q.firstTimePct !== null ? `${q.firstTimePct}%` : '—'}</b>
                    </span>
                  </td>
                  <td style={{ ...cellStyle, color: '#8a5a00', fontWeight: 700 }}>{q.reverted}</td>
                  <td style={cellStyle}>{q.avgDays !== null ? `${q.avgDays.toFixed(1)} days` : '—'}</td>
                </tr>
              ))}
              {qa.length === 0 && (
                <tr>
                  <td style={cellStyle} colSpan={5}>
                    No QA activity in this range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section style={panelStyle}>
        <h2 style={h2Style}>Projects in this range</h2>
        <div className="styled-scroll" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, marginTop: 10 }}>
            <thead>
              <tr style={headRowStyle}>
                <th style={thStyle}>Project</th>
                <th style={thStyle}>Client</th>
                <th style={thStyle}>Created</th>
                <th style={thStyle}>Tickets</th>
                <th style={thStyle}>Completed</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} style={{ borderBottom: `1px solid ${COLORS.border}` }}>
                  <td style={cellStyle}>
                    <Link href={`/projects/${r.slug}`} style={{ color: COLORS.ink, fontWeight: 700, textDecoration: 'none' }} title={`View ${r.name}`}>
                      {r.name}
                    </Link>
                  </td>
                  <td style={cellStyle}>{r.clientName}</td>
                  <td style={cellStyle}>{fmt(r.createdAt)}</td>
                  <td style={cellStyle}>{r.taskCount}</td>
                  <td style={cellStyle}>{r.completedCount}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td style={cellStyle} colSpan={5}>
                    No projects in this range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section style={panelStyle}>
        <h2 style={h2Style}>Project-wise analytics</h2>
        <p style={{ color: '#4a4768', fontSize: 12, margin: '4px 0 0' }}>
          Every ticket is counted once, by its current status: Success = completed, Failure = currently in Reverted, In Progress = everything else still active.
        </p>
        <div className="styled-scroll" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, marginTop: 10 }}>
            <thead>
              <tr style={headRowStyle}>
                <th style={thStyle}>Project</th>
                <th style={thStyle}>Total</th>
                <th style={thStyle}>Success</th>
                <th style={thStyle}>Failure</th>
                <th style={thStyle}>In Progress</th>
                <th style={thStyle}>Avg bug resolution</th>
              </tr>
            </thead>
            <tbody>
              {projectAnalytics.map((p) => (
                <tr key={p.id} style={{ borderBottom: `1px solid ${COLORS.border}` }}>
                  <td style={cellStyle}>
                    <Link href={`/projects/${p.slug}`} style={{ color: COLORS.ink, fontWeight: 700, textDecoration: 'none' }} title={`View ${p.name}`}>
                      {p.name}
                    </Link>
                  </td>
                  <td style={cellStyle}>{p.total}</td>
                  <td style={{ ...cellStyle, color: COLORS.mintText }}>{p.completed}</td>
                  <td style={{ ...cellStyle, color: p.reverted > 0 ? COLORS.danger : undefined }}>{p.reverted}</td>
                  <td style={cellStyle}>{p.inProgress}</td>
                  <td style={cellStyle}>{p.avgBugResolutionDays !== null ? `${p.avgBugResolutionDays.toFixed(1)}d` : '—'}</td>
                </tr>
              ))}
              {projectAnalytics.length === 0 && (
                <tr>
                  <td style={cellStyle} colSpan={6}>
                    No projects yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}

function Tile({ label, value, note, bg = '#fff', valueColor, light }: { label: string; value: number | string; note: string; bg?: string; valueColor?: string; light?: boolean }) {
  const solid = bg !== '#fff';
  return (
    <div style={{ background: bg, border: `1px solid ${solid ? bg : COLORS.border}`, borderRadius: 16, padding: '14px 16px', color: light ? '#fff' : COLORS.ink }}>
      <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.8 }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-heading)', fontSize: 30, fontWeight: 700, lineHeight: 1.2, color: valueColor }}>{value}</div>
      <div style={{ fontSize: 11, opacity: 0.75 }}>{note}</div>
    </div>
  );
}

const tilesStyle: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginTop: 16 };
const panelStyle: CSSProperties = { background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 20, marginTop: 16 };
const h2Style: CSSProperties = { fontSize: 16, color: COLORS.ink, margin: 0 };
const legendStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, border: `1px solid ${COLORS.border}`, borderRadius: 12, padding: '10px 12px' };
const miniStyle: CSSProperties = { borderRadius: 12, padding: '10px 14px', display: 'flex', flexDirection: 'column', fontSize: 11, fontWeight: 600 };
const calloutStyle: CSSProperties = { marginTop: 14, background: COLORS.ink, color: '#fff', borderRadius: 12, padding: '12px 14px', fontSize: 13 };
const exportStyle: CSSProperties = { padding: '12px 22px', borderRadius: 999, background: COLORS.primary, color: '#fff', textDecoration: 'none', fontSize: 14, fontWeight: 700, boxShadow: '0 10px 24px rgba(91,75,255,0.35)' };
const filterRowStyle: CSSProperties = { display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap', marginTop: 18, padding: 14, background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16 };
const filterLabelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: COLORS.ink };
const dateInputStyle: CSSProperties = { padding: '9px 12px', borderRadius: 10, border: `1px solid ${COLORS.border}`, font: 'inherit', fontSize: 13, background: '#fff' };
const applyButtonStyle: CSSProperties = { padding: '10px 20px', borderRadius: 999, border: 'none', background: COLORS.primary, color: '#fff', fontWeight: 700, cursor: 'pointer' };
const clearButtonStyle: CSSProperties = { padding: '10px 20px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', color: '#4a4768', fontWeight: 600, cursor: 'pointer' };
const headRowStyle: CSSProperties = { textAlign: 'left', borderBottom: `1px solid ${COLORS.border}` };
const thStyle: CSSProperties = { padding: '8px 12px', fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#6c68a0', fontWeight: 700 };
const cellStyle: CSSProperties = { padding: '12px', verticalAlign: 'middle' };
const initialsStyle: CSSProperties = { width: 28, height: 28, borderRadius: '50%', background: COLORS.primary, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 10, fontStyle: 'normal', fontWeight: 700 };
