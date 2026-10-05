import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { ALL_STATUSES, STATUS_LABELS } from '@/lib/statusFlow';
import { getPeriodStats, getProjectAnalyticsData, monthRange } from '@/lib/projectAnalytics';
import { getClientBugsForDate } from '@/lib/clientBugs';
import type { ClientBugRow } from '@/lib/clientBugs';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';
import DateInput from '@/components/DateInput';
import { useCalendarMode, useFormatDate } from '@/hooks/useCalendarMode';
import { BS_MAX_YEAR, BS_MIN_YEAR, BS_MONTHS, adToBs, toLocalDate } from '@/lib/calendar';
import HorizontalBarChart from '@/components/charts/HorizontalBarChart';
import TrendChart from '@/components/charts/TrendChart';
import DonutChart from '@/components/charts/DonutChart';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const QA_QUESTIONS = [
  'How is QA trending this month vs last month?',
  'Which project has the worst success rate?',
  'Which project is slowest to resolve bugs?',
  'Which project needs the most attention right now?',
  'Are we improving or regressing overall?',
];

type PeriodSummary = {
  label: string;
  completed: number;
  reverted: number;
  successRate: number | null;
  avgBugResolutionDays: number | null;
};

type Props = {
  currentUser: { name: string; role: string };
  kpis: {
    totalProjects: number;
    totalTasks: number;
    completedTasks: number;
    openTasks: number;
    reversionCount: number;
    avgBugResolutionDays: number | null;
  };
  statusBreakdown: { label: string; value: number }[];
  byProject: { label: string; value: number }[];
  completedTrend: { label: string; value: number }[];
  clientBugsToday: ClientBugRow[];
  todayDate: string;
  currentMonth: string;
  qaPulse: {
    successCount: number;
    failureCount: number;
    inProgressCount: number;
    successRate: number | null;
    present: PeriodSummary;
    previous: PeriodSummary;
  };
};

function startOfWeek(d: Date) {
  const copy = new Date(d);
  const day = copy.getDay();
  const diff = copy.getDate() - day + (day === 0 ? -6 : 1);
  copy.setDate(diff);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const now = new Date();
  const presentRange = { start: monthRange(now.getFullYear(), now.getMonth()).start, end: now };
  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthRange = monthRange(lastMonthDate.getFullYear(), lastMonthDate.getMonth());

  const [totalProjects, totalTasks, completedTasks, reversionCount, statusGroups, completedEvents, { projectAnalytics, bugRows }] =
    await Promise.all([
      prisma.project.count(),
      prisma.task.count({ where: { parentTaskId: null } }),
      prisma.task.count({ where: { status: 'COMPLETED', parentTaskId: null } }),
      prisma.taskStatusEvent.count({ where: { toStatus: 'REVERTED', task: { parentTaskId: null } } }),
      prisma.task.groupBy({ by: ['status'], where: { parentTaskId: null }, _count: true }),
      prisma.taskStatusEvent.findMany({
        where: {
          toStatus: 'COMPLETED',
          task: { parentTaskId: null },
          changedAt: { gte: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7 * 8) },
        },
        select: { changedAt: true },
      }),
      getProjectAnalyticsData(),
    ]);

  const statusCountMap = new Map(statusGroups.map((g) => [g.status, g._count]));
  const statusBreakdown = ALL_STATUSES.map((s) => ({ label: STATUS_LABELS[s], value: statusCountMap.get(s) ?? 0 }));

  const weekBuckets = new Map<string, number>();
  for (let i = 7; i >= 0; i--) {
    const weekStart = startOfWeek(new Date(now.getTime() - i * 7 * 24 * 60 * 60 * 1000));
    weekBuckets.set(weekStart.toISOString().slice(0, 10), 0);
  }
  for (const e of completedEvents) {
    const key = startOfWeek(e.changedAt).toISOString().slice(0, 10);
    if (weekBuckets.has(key)) weekBuckets.set(key, (weekBuckets.get(key) ?? 0) + 1);
  }
  const completedTrend = [...weekBuckets.entries()].map(([key, value]) => ({
    label: new Date(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    value,
  }));

  const overallAvgBugResolutionDays =
    bugRows.length > 0 ? bugRows.reduce((sum, b) => sum + b.durationHours, 0) / bugRows.length / 24 : null;

  const byProject = projectAnalytics.map((p) => ({ label: p.name, value: p.total })).sort((a, b) => b.value - a.value);

  const clientBugsToday = await getClientBugsForDate(now);

  const successCount = projectAnalytics.reduce((sum, p) => sum + p.completed, 0);
  const failureCount = projectAnalytics.reduce((sum, p) => sum + p.reverted, 0);
  const inProgressCount = projectAnalytics.reduce((sum, p) => sum + p.inProgress, 0);
  const overallSuccessRate = successCount + failureCount > 0 ? (successCount / (successCount + failureCount)) * 100 : null;

  const [presentStats, previousStats] = await Promise.all([
    getPeriodStats(presentRange, bugRows),
    getPeriodStats(lastMonthRange, bugRows),
  ]);

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      kpis: {
        totalProjects,
        totalTasks,
        completedTasks,
        openTasks: totalTasks - completedTasks,
        reversionCount,
        avgBugResolutionDays: overallAvgBugResolutionDays,
      },
      statusBreakdown,
      byProject,
      completedTrend,
      clientBugsToday,
      todayDate: now.toISOString().slice(0, 10),
      currentMonth: now.toISOString().slice(0, 7),
      qaPulse: {
        successCount,
        failureCount,
        inProgressCount,
        successRate: overallSuccessRate,
        present: { label: now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), ...presentStats },
        previous: { label: lastMonthDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), ...previousStats },
      },
    },
  };
};

export default function Dashboard({
  currentUser,
  kpis,
  statusBreakdown,
  byProject,
  completedTrend,
  clientBugsToday,
  todayDate,
  currentMonth,
  qaPulse,
}: Props) {
  const [calMode] = useCalendarMode();
  const fmt = useFormatDate();
  const [bugDate, setBugDate] = useState(todayDate);
  const [clientBugs, setClientBugs] = useState(clientBugsToday);
  const [loadingBugs, setLoadingBugs] = useState(false);
  const [qaQuestionAsked, setQaQuestionAsked] = useState<string | null>(null);
  const [qaInsight, setQaInsight] = useState<string | null>(null);
  const [qaInsightError, setQaInsightError] = useState<string | null>(null);
  const [generatingInsight, setGeneratingInsight] = useState(false);
  const [customQuestion, setCustomQuestion] = useState('');

  async function askQaQuestion(question: string) {
    setGeneratingInsight(true);
    setQaInsightError(null);
    setQaQuestionAsked(question);
    try {
      const res = await fetch('/api/ai/qa-insight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQaInsightError(data.error || 'Failed to generate an answer');
        return;
      }
      setQaInsight(data.insight);
      setCustomQuestion('');
    } catch {
      setQaInsightError('Network error');
    } finally {
      setGeneratingInsight(false);
    }
  }

  async function loadBugsForDate(date: string) {
    setBugDate(date);
    if (date === todayDate) {
      setClientBugs(clientBugsToday);
      return;
    }
    setLoadingBugs(true);
    try {
      const res = await fetch(`/api/reports/client-bugs?date=${date}`);
      const data = await res.json();
      if (res.ok) setClientBugs(data.bugs);
    } catch {
      // transient — the date input stays interactive to retry
    } finally {
      setLoadingBugs(false);
    }
  }

  // Falls back to the browser's own current month if the server-supplied one is ever
  // missing — the picker must never render blank, and stays open-ended into future months/years.
  const [month, setMonth] = useState(() => currentMonth || new Date().toISOString().slice(0, 7));
  const [summaryYear, summaryMonthNum] = month.split('-').map(Number);
  function setMonthParts(year: number, monthNum: number) {
    setMonth(`${year}-${String(monthNum).padStart(2, '0')}`);
  }
  const baseYear = Number((currentMonth || new Date().toISOString().slice(0, 7)).slice(0, 4));
  const yearOptions = Array.from({ length: 5 }, (_, i) => baseYear - 3 + i);
  // Bikram Sambat month picker state (only used while the AD/BS switch is on BS).
  const todayBs = adToBs(toLocalDate(todayDate));
  const [bsYear, setBsYear] = useState(todayBs?.y ?? BS_MIN_YEAR);
  const [bsMonth, setBsMonth] = useState(todayBs?.m ?? 1);
  const bsBaseYear = todayBs?.y ?? BS_MAX_YEAR;
  const bsYearOptions = Array.from({ length: 5 }, (_, i) => bsBaseYear - 3 + i).filter((y) => y >= BS_MIN_YEAR && y <= BS_MAX_YEAR);
  const [summary, setSummary] = useState<string | null>(null);
  const [summaryMeta, setSummaryMeta] = useState<{ count: number; monthLabel: string } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [monthlyQa, setMonthlyQa] = useState<string | null>(null);

  async function generateSummary() {
    setGenerating(true);
    setSummaryError(null);
    setMonthlyQa(null);
    fetch('/api/ai/qa-insight', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Give me a short note on QA performance: verification speed, reverted tickets and what to watch next month.' }),
    })
      .then((r) => r.json())
      .then((d) => setMonthlyQa(d.insight ?? d.error ?? null))
      .catch(() => setMonthlyQa(null));
    try {
      const res = await fetch('/api/ai/monthly-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(calMode === 'BS' ? { calendar: 'BS', bsYear, bsMonth } : { month }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSummaryError(data.error || 'Failed to generate summary');
        return;
      }
      setSummary(data.summary);
      setSummaryMeta({ count: data.count, monthLabel: data.monthLabel });
    } catch {
      setSummaryError('Network error');
    } finally {
      setGenerating(false);
    }
  }

  return (
    <AppShell currentUser={currentUser}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h1 style={{ color: COLORS.ink, margin: 0, fontSize: 36 }}>Dashboard</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>
            {new Date(todayDate + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · All projects
          </p>
        </div>
        <a href="/api/reports/analytics-export" style={exportButtonStyle} title="Download analytics as an Excel file">
          Export analytics (Excel)
        </a>
      </div>

      <div style={kpiRowStyle}>
        <StatTile label="Projects" value={kpis.totalProjects} />
        <StatTile label="Total tickets" value={kpis.totalTasks} note="across all projects" variant="primary" />
        <StatTile
          label="Completed"
          value={kpis.completedTasks}
          note={`${kpis.totalTasks ? Math.round((kpis.completedTasks / kpis.totalTasks) * 100) : 0}% of all tickets`}
          variant="mint"
        />
        <StatTile label="Open" value={kpis.openTasks} note={`${kpis.totalTasks ? Math.round((kpis.openTasks / kpis.totalTasks) * 100) : 0}% still in progress`} />
        <StatTile label="Reversions" value={kpis.reversionCount} note="in the Reverted lane" variant="amber" />
        <StatTile
          label="Avg bug resolution"
          value={kpis.avgBugResolutionDays !== null ? `${kpis.avgBugResolutionDays.toFixed(1)}d` : '—'}
          note="from report to Completed"
          variant="dark"
        />
      </div>

      <div style={chartsGridStyle}>
        <HorizontalBarChart title="Tickets by status" data={statusBreakdown} />
        <HorizontalBarChart title="Tickets by project" data={byProject} />
      </div>

      <div style={{ marginTop: 16 }}>
        <TrendChart title="Tickets completed per week (last 8 weeks)" data={completedTrend} />
      </div>

      <section style={sectionStyle}>
        <h2 style={h2Style}>QA Success</h2>

        <div style={qaPulseGridStyle}>
          <DonutChart
            title="Ticket outcomes — all projects"
            centerLabel="Total tickets"
            segments={[
              { label: 'Success', value: qaPulse.successCount, color: '#0ca30c', icon: '✓' },
              { label: 'Failure', value: qaPulse.failureCount, color: '#d03b3b', icon: '✕' },
              { label: 'In Progress', value: qaPulse.inProgressCount, color: '#fab219', icon: '…' },
            ]}
          />

          <div style={qaSideStyle}>
            <div style={heroTileStyle}>
              <div style={{ fontSize: 12, color: '#888' }}>Overall QA success rate</div>
              <div style={heroValueStyle}>{qaPulse.successRate !== null ? `${qaPulse.successRate.toFixed(0)}%` : '—'}</div>
              <div style={{ fontSize: 11, color: '#aaa' }}>completed vs. reverted, all time</div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <DeltaTile
                label="Tickets completed"
                presentValue={qaPulse.present.completed}
                previousValue={qaPulse.previous.completed}
                format={(v) => (v !== null ? `${v}` : '—')}
                upIsGood
              />
              <DeltaTile
                label="Success rate"
                presentValue={qaPulse.present.successRate}
                previousValue={qaPulse.previous.successRate}
                format={(v) => (v !== null ? `${v.toFixed(0)}%` : '—')}
                upIsGood
              />
              <DeltaTile
                label="Avg bug resolution"
                presentValue={qaPulse.present.avgBugResolutionDays}
                previousValue={qaPulse.previous.avgBugResolutionDays}
                format={(v) => (v !== null ? `${v.toFixed(1)}d` : '—')}
                upIsGood={false}
              />
            </div>
            <p style={{ fontSize: 11, color: '#aaa', margin: 0 }}>
              {qaPulse.present.label} (month-to-date) vs {qaPulse.previous.label}
            </p>
          </div>
        </div>

        <div style={aiInsightBoxStyle}>
          <strong style={{ color: COLORS.ink, fontSize: 13 }}>🤖 AI Analytics</strong>
          <p style={{ margin: '4px 0 10px', fontSize: 12, color: '#aaa' }}>
            Ask a question about QA performance and let the AI answer it from the live data above.
          </p>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {QA_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                style={questionChipStyle}
                onClick={() => askQaQuestion(q)}
                disabled={generatingInsight}
                title={`Ask: "${q}"`}
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (customQuestion.trim()) askQaQuestion(customQuestion.trim());
            }}
            style={{ display: 'flex', gap: 8, marginTop: 10 }}
          >
            <input
              style={questionInputStyle}
              value={customQuestion}
              onChange={(e) => setCustomQuestion(e.target.value)}
              placeholder="Or ask your own question…"
              title="Type a question about QA performance"
            />
            <button type="submit" style={secondaryButtonStyle} disabled={generatingInsight || !customQuestion.trim()} title="Ask the AI this question">
              {generatingInsight ? 'Thinking…' : 'Ask'}
            </button>
          </form>

          {qaInsightError && <p style={{ color: COLORS.danger, marginTop: 10, fontSize: 13 }}>{qaInsightError}</p>}
          {qaQuestionAsked && qaInsight && (
            <div style={{ marginTop: 12 }}>
              <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: '#888' }}>Q: {qaQuestionAsked}</p>
              <p style={{ margin: '4px 0 0', lineHeight: 1.6, color: COLORS.ink }}>{qaInsight}</p>
            </div>
          )}
        </div>
      </section>

      <section style={sectionStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ ...h2Style, marginBottom: 0 }}>Client Reported Bugs</h2>
          <DateInput
            style={monthInputStyle}
            value={bugDate}
            max={todayDate}
            onChange={loadBugsForDate}
            title="Choose a date to view client-reported bugs"
          />
        </div>
        <div className="styled-scroll" style={{ overflowX: 'auto', marginTop: 10 }}>
          <table style={tableStyle}>
            <thead>
              <tr style={theadRowStyle}>
                <th style={cellStyle}>Bug</th>
                <th style={cellStyle}>Project</th>
                <th style={cellStyle}>Reported</th>
                <th style={cellStyle}>Status</th>
              </tr>
            </thead>
            <tbody>
              {clientBugs.map((b) => (
                <tr key={b.taskId} style={rowStyle}>
                  <td style={cellStyle}>
                    <Link
                      href={`/projects/${b.projectSlug}/tasks/${b.taskId}`}
                      style={{ color: COLORS.ink, textDecoration: 'none' }}
                      title={`View ticket: ${b.name}`}
                    >
                      {b.name}
                    </Link>
                  </td>
                  <td style={cellStyle}>{b.projectName}</td>
                  <td style={cellStyle}>{new Date(b.reportedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
                  <td style={cellStyle}>{STATUS_LABELS[b.status as keyof typeof STATUS_LABELS] ?? b.status}</td>
                </tr>
              ))}
              {!loadingBugs && clientBugs.length === 0 && (
                <tr>
                  <td style={cellStyle} colSpan={4}>
                    No bugs reported by clients on {fmt(bugDate)}.
                  </td>
                </tr>
              )}
              {loadingBugs && (
                <tr>
                  <td style={cellStyle} colSpan={4}>
                    Loading…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section style={summaryPanelStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: 18, margin: 0, color: '#fff' }}>
            <span style={{ color: COLORS.mint }}>✦</span> Monthly summary
          </h2>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {calMode === 'BS' ? (
              <>
                <select style={darkSelectStyle} value={bsMonth} onChange={(e) => setBsMonth(Number(e.target.value))} title="Choose a Bikram Sambat month for the summary">
                  {BS_MONTHS.map((name, i) => (
                    <option key={name} value={i + 1}>
                      {name}
                    </option>
                  ))}
                </select>
                <select style={darkSelectStyle} value={bsYear} onChange={(e) => setBsYear(Number(e.target.value))} title="Choose a Bikram Sambat year for the summary">
                  {bsYearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y} BS
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <select style={darkSelectStyle} value={summaryMonthNum} onChange={(e) => setMonthParts(summaryYear, Number(e.target.value))} title="Choose a month for the summary">
                  {MONTH_NAMES.map((name, i) => (
                    <option key={name} value={i + 1}>
                      {name}
                    </option>
                  ))}
                </select>
                <select style={darkSelectStyle} value={summaryYear} onChange={(e) => setMonthParts(Number(e.target.value), summaryMonthNum)} title="Choose a year for the summary">
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>
        {summaryError && <p style={{ color: '#ffb4a8', fontSize: 13, margin: '12px 0 0' }}>{summaryError}</p>}
        <p style={{ margin: '14px 0 0', lineHeight: 1.6, fontSize: 14 }}>
          {summary ?? 'AI summary appears here: what the team completed this month, which projects moved fastest and where client bugs came from.'}
        </p>
        {summary && summaryMeta && (
          <p style={{ margin: '6px 0 0', fontSize: 12, opacity: 0.7 }}>
            Based on {summaryMeta.count} ticket{summaryMeta.count === 1 ? '' : 's'} completed in {summaryMeta.monthLabel}, across all projects.
          </p>
        )}
        <div style={{ borderTop: '1px solid #2e2a52', margin: '14px 0', paddingTop: 12 }}>
          <b style={{ color: COLORS.mint, fontSize: 13 }}>QA insight</b>
          <p style={{ margin: '6px 0 0', lineHeight: 1.6, fontSize: 14 }}>
            {monthlyQa ?? 'AI note on QA performance: verification speed, reverted tickets and what to watch next month.'}
          </p>
        </div>
        <button style={summaryButtonStyle} onClick={generateSummary} disabled={generating} title="Generate an AI summary and QA insight">
          {generating ? 'Generating…' : 'Generate summary'}
        </button>
      </section>
    </AppShell>
  );
}

type TileVariant = 'plain' | 'primary' | 'mint' | 'amber' | 'dark';

function StatTile({ label, value, note, variant = 'plain' }: { label: string; value: number | string; note?: string; variant?: TileVariant }) {
  const bg = variant === 'primary' ? COLORS.primary : variant === 'mint' ? COLORS.mint : variant === 'dark' ? COLORS.ink : '#fff';
  const solid = variant === 'primary' || variant === 'dark';
  const valueColor = variant === 'amber' ? '#8a5a00' : variant === 'dark' ? '#9d93ff' : COLORS.ink;
  return (
    <div
      style={{
        ...tileStyle,
        background: bg,
        color: solid ? '#fff' : COLORS.ink,
        borderColor: variant === 'plain' || variant === 'amber' ? COLORS.border : bg,
        boxShadow: variant === 'primary' ? '0 14px 28px rgba(91,75,255,0.3)' : 'none',
      }}
    >
      <div style={{ fontSize: 12, fontWeight: 600, opacity: solid ? 0.9 : 0.7 }}>{label}</div>
      <div style={{ fontSize: 32, fontWeight: 700, color: valueColor, fontFamily: 'var(--font-heading)', lineHeight: 1.2 }}>{value}</div>
      {note && <div style={{ fontSize: 11, opacity: solid ? 0.85 : 0.65 }}>{note}</div>}
    </div>
  );
}

function DeltaTile({
  label,
  presentValue,
  previousValue,
  format,
  upIsGood,
}: {
  label: string;
  presentValue: number | null;
  previousValue: number | null;
  format: (v: number | null) => string;
  upIsGood: boolean;
}) {
  let deltaLabel: string | null = null;
  let deltaColor = '#888';
  if (presentValue !== null && previousValue !== null && previousValue !== 0) {
    const pct = ((presentValue - previousValue) / Math.abs(previousValue)) * 100;
    if (Math.abs(pct) < 0.5) {
      deltaLabel = '— flat';
    } else {
      const isUp = pct > 0;
      const isGood = isUp === upIsGood;
      deltaColor = isGood ? '#0ca30c' : '#d03b3b';
      deltaLabel = `${isUp ? '▲' : '▼'} ${Math.abs(pct).toFixed(0)}%`;
    }
  }
  return (
    <div style={deltaTileStyle}>
      <div style={{ fontSize: 11, color: '#888' }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: COLORS.ink, fontFamily: 'var(--font-heading)' }}>{format(presentValue)}</div>
      {deltaLabel && (
        <div style={{ fontSize: 11, fontWeight: 600, color: deltaColor }} title="Compared to last month">
          {deltaLabel} vs last month
        </div>
      )}
    </div>
  );
}

const kpiRowStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
  gap: 12,
  marginBottom: 20,
};

const tileStyle: CSSProperties = {
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 16,
  padding: '16px 18px',
};

const chartsGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
  gap: 16,
};

const sectionStyle: CSSProperties = { marginTop: 28, paddingTop: 20, borderTop: `1px solid ${COLORS.border}` };

const qaPulseGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
  gap: 16,
  marginTop: 14,
};

const qaSideStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
};

const heroTileStyle: CSSProperties = {
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 16,
  padding: '14px 18px',
};

const heroValueStyle: CSSProperties = {
  fontSize: 40,
  fontWeight: 700,
  color: COLORS.ink,
  fontFamily: 'var(--font-heading)',
  lineHeight: 1.15,
};

const deltaTileStyle: CSSProperties = {
  flex: '1 1 130px',
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 16,
  padding: '10px 14px',
};

const aiInsightBoxStyle: CSSProperties = {
  marginTop: 16,
  padding: 16,
  background: COLORS.cream,
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
};

const questionChipStyle: CSSProperties = {
  padding: '7px 14px',
  borderRadius: 999,
  border: `1px solid ${COLORS.primary}`,
  background: '#fff',
  color: COLORS.primary,
  cursor: 'pointer',
  fontSize: 12,
};

const questionInputStyle: CSSProperties = {
  flex: 1,
  padding: '8px 12px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  font: 'inherit',
  fontSize: 13,
};
const h2Style: CSSProperties = { fontSize: 18, marginBottom: 4, color: COLORS.ink };
const tableStyle: CSSProperties = { width: '100%', borderCollapse: 'collapse', fontSize: 14, marginTop: 10 };
const theadRowStyle: CSSProperties = { textAlign: 'left', borderBottom: `2px solid ${COLORS.border}` };
const rowStyle: CSSProperties = { borderBottom: `1px solid ${COLORS.border}` };
const cellStyle: CSSProperties = { padding: '8px 12px', verticalAlign: 'top' };

const exportButtonStyle: CSSProperties = {
  padding: '10px 18px',
  borderRadius: 999,
  border: `1.5px solid ${COLORS.primary}`,
  background: '#fff',
  color: COLORS.primary,
  textDecoration: 'none',
  fontSize: 13,
  fontWeight: 600,
};

const secondaryButtonStyle: CSSProperties = {
  padding: '9px 18px',
  borderRadius: 999,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  fontWeight: 700,
  cursor: 'pointer',
};

const monthInputStyle: CSSProperties = {
  padding: '7px 10px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  font: 'inherit',
};

const summaryPanelStyle: CSSProperties = { marginTop: 24, padding: 22, background: COLORS.ink, color: '#e3e1f5', borderRadius: 20 };
const darkSelectStyle: CSSProperties = { padding: '7px 12px', borderRadius: 999, border: '1px solid #2e2a52', background: '#1f1d3a', color: '#fff', font: 'inherit', fontSize: 12 };
const summaryButtonStyle: CSSProperties = { padding: '10px 20px', borderRadius: 999, border: 'none', background: COLORS.primary, color: '#fff', fontWeight: 700, cursor: 'pointer' };

const summaryBoxStyle: CSSProperties = {
  marginTop: 14,
  padding: 18,
  background: COLORS.ink,
  borderRadius: 20,
  fontSize: 14,
  color: '#e3e1f5',
};
