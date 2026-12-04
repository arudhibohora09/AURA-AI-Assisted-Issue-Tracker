import ExcelJS from 'exceljs';
import type { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { computeTaskStatusDates } from '@/lib/taskStatusDates';
import { BUG_TASK_TYPES } from '@/lib/projectAnalytics';
import { sprintDoneStatuses, STATUS_LABELS, ALL_STATUSES } from '@/lib/statusFlow';
import { taskKey } from '@/lib/devKeys';
import { TYPE_LABELS, type WorkItemType } from '@/lib/taskTypes';
import { invoiceTotal } from '@/lib/billingTypes';
import { getTimeLogReport } from '@/lib/timeLogReport';
import { WORKDAY_MINUTES } from '@/lib/timeLogTypes';

export type ReportKind = 'monthly' | 'quarterly' | 'yearly' | 'kpi';

export type ReportRequest = {
  kind: ReportKind;
  start: Date;
  end: Date; // exclusive
  /** True when the KPI report covers everything (no from/to chosen). */
  allTime: boolean;
  projectId: string | null;
  includeBusiness: boolean;
  /** Set for everyone except administrators: time-log detail is limited to this person. Null = everyone's. */
  viewerId: string | null;
};

const DAY = 86_400_000;
const NOT_STARTED = new Set<TaskStatus>(['BACKLOG', 'TASK_BREAKDOWN', 'TODO']);

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Turns the query of a download request into a period. Returns an error message when it is invalid. */
export function resolvePeriod(query: Record<string, string | string[] | undefined>, now = new Date()): { start: Date; end: Date; allTime: boolean; label: string; kind: ReportKind } | { error: string } {
  const one = (k: string) => (typeof query[k] === 'string' ? (query[k] as string) : '');
  const kind = one('type') as ReportKind;
  const year = Number(one('year')) || now.getFullYear();
  if (!['monthly', 'quarterly', 'yearly', 'kpi'].includes(kind)) return { error: 'type must be monthly, quarterly, yearly or kpi' };
  if (year < 2000 || year > 2100) return { error: 'Invalid year' };

  if (kind === 'monthly') {
    const month = Number(one('month')) || now.getMonth() + 1;
    if (month < 1 || month > 12) return { error: 'month must be 1-12' };
    return { kind, allTime: false, start: new Date(year, month - 1, 1), end: new Date(year, month, 1), label: `${MONTHS[month - 1]} ${year}` };
  }
  if (kind === 'quarterly') {
    const quarter = Number(one('quarter')) || Math.floor(now.getMonth() / 3) + 1;
    if (quarter < 1 || quarter > 4) return { error: 'quarter must be 1-4' };
    return { kind, allTime: false, start: new Date(year, (quarter - 1) * 3, 1), end: new Date(year, quarter * 3, 1), label: `Q${quarter} ${year}` };
  }
  if (kind === 'yearly') {
    return { kind, allTime: false, start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1), label: `${year}` };
  }
  const from = one('from');
  const to = one('to');
  const start = from ? new Date(`${from}T00:00:00`) : new Date(0);
  const end = to ? new Date(new Date(`${to}T00:00:00`).getTime() + DAY) : new Date('2100-01-01T00:00:00');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return { error: 'Invalid from/to date' };
  if (end <= start) return { error: '"From" must be before "To"' };
  const allTime = !from && !to;
  return { kind, allTime, start, end, label: allTime ? 'All time' : `${from || 'start'} to ${to || 'today'}` };
}

type TaskRow = Awaited<ReturnType<typeof loadTasks>>[number];
type LogRow = { projectId: string; userId: string; minutes: number; loggedAt: Date };

async function loadTasks(projectId: string | null) {
  return prisma.task.findMany({
    where: { parentTaskId: null, ...(projectId ? { projectId } : {}) },
    select: {
      id: true,
      number: true,
      name: true,
      taskType: true,
      priority: true,
      status: true,
      projectId: true,
      createdAt: true,
      deadline: true,
      createdBy: { select: { role: true } },
      assignees: { select: { user: { select: { id: true, name: true } } } },
      statusEvents: { select: { fromStatus: true, toStatus: true, changedAt: true, changedBy: { select: { id: true, name: true, role: true } } } },
    },
  });
}

type Enriched = {
  t: TaskRow;
  dates: ReturnType<typeof computeTaskStatusDates>;
  /** First COMPLETED event inside the window, if any. */
  completedIn: (s: Date, e: Date) => Date | null;
  revertsIn: (s: Date, e: Date) => number;
};

function enrich(t: TaskRow): Enriched {
  const events = t.statusEvents;
  return {
    t,
    dates: computeTaskStatusDates(events),
    completedIn: (s, e) => {
      const hit = events.filter((x) => x.toStatus === 'COMPLETED' && x.changedAt >= s && x.changedAt < e).sort((a, b) => a.changedAt.getTime() - b.changedAt.getTime())[0];
      return hit ? hit.changedAt : null;
    },
    revertsIn: (s, e) => events.filter((x) => x.toStatus === 'REVERTED' && x.changedAt >= s && x.changedAt < e).length,
  };
}

const inRange = (d: Date, s: Date, e: Date) => d >= s && d < e;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export type Metrics = {
  created: number;
  completed: number;
  revertEvents: number;
  revertedTickets: number;
  successRate: number | null;
  avgResolutionDays: number | null;
  withDeadline: number;
  onTime: number;
  bugsLogged: number;
  bugsFixed: number;
  avgBugDays: number | null;
  clientConcerns: number;
  hours: number;
};

/** Concerns clients raised through the Business Portal (not the Client Concern ticket type). */
type ConcernRow = { projectId: string; createdAt: Date };

function metrics(items: Enriched[], logs: LogRow[], s: Date, e: Date, concerns: ConcernRow[] = []): Metrics {
  let created = 0;
  let completed = 0;
  let revertEvents = 0;
  let revertedTickets = 0;
  let withDeadline = 0;
  let onTime = 0;
  let bugsLogged = 0;
  let bugsFixed = 0;
  const resolution: number[] = [];
  const bugDays: number[] = [];

  for (const it of items) {
    const { t } = it;
    const isBug = BUG_TASK_TYPES.has(t.taskType);
    if (inRange(t.createdAt, s, e)) {
      created++;
      if (isBug) bugsLogged++;
    }
    const done = it.completedIn(s, e);
    if (done) {
      completed++;
      resolution.push((done.getTime() - t.createdAt.getTime()) / DAY);
      if (t.deadline) {
        withDeadline++;
        if (done <= new Date(t.deadline.getTime() + DAY - 1)) onTime++;
      }
    }
    const reverts = it.revertsIn(s, e);
    revertEvents += reverts;
    if (reverts > 0) revertedTickets++;
    const verified = it.dates.enteredAt.VERIFICATION;
    if (isBug && verified && inRange(verified, s, e)) {
      bugsFixed++;
      bugDays.push((verified.getTime() - t.createdAt.getTime()) / DAY);
    }
  }
  const minutes = logs.filter((l) => inRange(l.loggedAt, s, e)).reduce((sum, l) => sum + l.minutes, 0);
  return {
    created,
    completed,
    revertEvents,
    revertedTickets,
    successRate: completed + revertEvents > 0 ? completed / (completed + revertEvents) : null,
    avgResolutionDays: avg(resolution),
    withDeadline,
    onTime,
    bugsLogged,
    bugsFixed,
    avgBugDays: avg(bugDays),
    clientConcerns: concerns.filter((c) => inRange(c.createdAt, s, e)).length,
    hours: minutes / 60,
  };
}

/** Weekly buckets inside a month, otherwise calendar months (capped at the latest 36). */
function buckets(kind: ReportKind, s: Date, e: Date, firstActivity: Date | null): { label: string; start: Date; end: Date }[] {
  const out: { label: string; start: Date; end: Date }[] = [];
  if (kind === 'monthly') {
    for (let d = new Date(s), i = 1; d < e; d = new Date(d.getTime() + 7 * DAY), i++) {
      const end = new Date(Math.min(d.getTime() + 7 * DAY, e.getTime()));
      out.push({ label: `Week ${i} (${d.toISOString().slice(5, 10)} to ${new Date(end.getTime() - DAY).toISOString().slice(5, 10)})`, start: new Date(d), end });
    }
    return out;
  }
  let from = s;
  let to = e;
  if (kind === 'kpi') {
    const now = new Date();
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    to = e < last ? e : last;
    const first = firstActivity ?? s;
    from = new Date(Math.max(s.getTime(), new Date(first.getFullYear(), first.getMonth(), 1).getTime()));
  }
  for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d < to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    out.push({ label: `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`, start: d, end: new Date(d.getFullYear(), d.getMonth() + 1, 1) });
  }
  return out.slice(-36);
}

// ---------------------------------------------------------------- workbook helpers

const HEAD_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5B4BFF' } };

function sheet(wb: ExcelJS.Workbook, name: string, columns: { header: string; key: string; width: number; fmt?: string }[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width, style: c.fmt ? { numFmt: c.fmt } : undefined }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = HEAD_FILL;
  head.alignment = { vertical: 'middle', wrapText: true };
  head.height = 26;
  return ws;
}

const PCT = '0.0%';
const DEC = '0.0';
const DATETIME = 'yyyy-mm-dd hh:mm';
const num = (v: number | null, digits = 1) => (v === null ? 'n/a' : Number(v.toFixed(digits)));

const METRIC_COLUMNS = [
  { header: 'Tickets created', key: 'created', width: 14 },
  { header: 'Success (completed)', key: 'completed', width: 18 },
  { header: 'Failure (reverted events)', key: 'revertEvents', width: 20 },
  { header: 'Tickets reverted', key: 'revertedTickets', width: 16 },
  { header: 'Success rate', key: 'successRate', width: 13, fmt: PCT },
  { header: 'Avg resolution (days)', key: 'avgResolutionDays', width: 18, fmt: DEC },
  { header: 'On-time completions', key: 'onTime', width: 18 },
  { header: 'Completed with deadline', key: 'withDeadline', width: 20 },
  { header: 'Bugs logged', key: 'bugsLogged', width: 12 },
  { header: 'Bugs fixed', key: 'bugsFixed', width: 12 },
  { header: 'Avg bug resolution (days)', key: 'avgBugDays', width: 20, fmt: DEC },
  { header: 'Client concerns', key: 'clientConcerns', width: 14 },
  { header: 'Hours logged', key: 'hours', width: 13, fmt: DEC },
];

function metricRow(m: Metrics) {
  return {
    created: m.created,
    completed: m.completed,
    revertEvents: m.revertEvents,
    revertedTickets: m.revertedTickets,
    successRate: m.successRate,
    avgResolutionDays: m.avgResolutionDays === null ? 'n/a' : Number(m.avgResolutionDays.toFixed(2)),
    onTime: m.onTime,
    withDeadline: m.withDeadline,
    bugsLogged: m.bugsLogged,
    bugsFixed: m.bugsFixed,
    avgBugDays: m.avgBugDays === null ? 'n/a' : Number(m.avgBugDays.toFixed(2)),
    clientConcerns: m.clientConcerns,
    hours: Number(m.hours.toFixed(1)),
  };
}

// ---------------------------------------------------------------- the report

export async function buildReportWorkbook(req: ReportRequest, label: string): Promise<ExcelJS.Workbook> {
  const { start, end, projectId } = req;
  const [projects, tasks, rawLogs, sprints, devLinks, concerns] = await Promise.all([
    prisma.project.findMany({ where: projectId ? { id: projectId } : {}, select: { id: true, name: true, slug: true, keyPrefix: true }, orderBy: { name: 'asc' } }),
    loadTasks(projectId),
    prisma.timeLogEntry.findMany({ where: { loggedAt: { gte: start, lt: end }, ...(projectId ? { task: { projectId } } : {}) }, select: { minutes: true, loggedAt: true, userId: true, task: { select: { projectId: true } } } }),
    prisma.sprint.findMany({
      where: { ...(projectId ? { projectId } : {}), OR: [{ endDate: { gte: start, lt: end } }, { completedAt: { gte: start, lt: end } }] },
      select: { name: true, status: true, endStage: true, startDate: true, endDate: true, completedAt: true, project: { select: { name: true } }, tasks: { where: { parentTaskId: null }, select: { status: true } } },
      orderBy: { endDate: 'asc' },
    }),
    prisma.devLink.findMany({ where: { createdAt: { gte: start, lt: end }, ...(projectId ? { projectId } : {}) }, select: { projectId: true, kind: true, state: true, environment: true, sha: true, taskId: true } }),
    prisma.clientConcern.findMany({ where: projectId ? { projectId } : {}, select: { projectId: true, createdAt: true } }),
  ]);
  const logs: LogRow[] = rawLogs.map((l) => ({ projectId: l.task.projectId, userId: l.userId, minutes: l.minutes, loggedAt: l.loggedAt }));
  const items = tasks.map(enrich);
  const projectById = new Map(projects.map((p) => [p.id, p]));

  const overall = metrics(items, logs, start, end, concerns);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'aura';
  wb.created = new Date();

  const title = { monthly: 'Monthly report', quarterly: 'Quarterly report', yearly: 'Yearly report', kpi: 'KPI metrics' }[req.kind];
  const scopeName = projectId ? projectById.get(projectId)?.name ?? 'Project' : 'All projects';

  // ---- Summary
  const summary = sheet(wb, 'Summary', [
    { header: 'Metric', key: 'metric', width: 38 },
    { header: 'Value', key: 'value', width: 18 },
    { header: 'What it means', key: 'note', width: 80 },
  ]);
  const snapshot = {
    total: items.length,
    completed: items.filter((i) => i.t.status === 'COMPLETED').length,
    reverted: items.filter((i) => i.t.status === 'REVERTED').length,
    notStarted: items.filter((i) => NOT_STARTED.has(i.t.status)).length,
  };
  const inFlight = snapshot.total - snapshot.completed - snapshot.reverted - snapshot.notStarted;
  const rows: [string, string | number | Date, string][] = [
    [title, label, ''],
    ['Scope', scopeName, ''],
    ['Generated', new Date(), ''],
    ['', '', ''],
    ['Tickets created in period', overall.created, 'Top-level tickets (not subtasks) created in the period.'],
    ['SUCCESS: tickets completed', overall.completed, 'Tickets that reached Completed during the period.'],
    ['FAILURE: reverted events', overall.revertEvents, 'Times a ticket was sent back (Reverted) during the period.'],
    ['Tickets reverted', overall.revertedTickets, 'Distinct tickets that were sent back at least once in the period.'],
    ['Success rate', overall.successRate === null ? 'n/a' : overall.successRate, 'Completed / (Completed + Reverted events).'],
    ['Failure rate', overall.successRate === null ? 'n/a' : 1 - overall.successRate, 'Reverted events / (Completed + Reverted events).'],
    ['Avg resolution (days)', num(overall.avgResolutionDays, 2), 'Average days from creation to Completed, for tickets completed in the period.'],
    ['On-time completions', overall.withDeadline ? overall.onTime / overall.withDeadline : 'n/a', `${overall.onTime} of ${overall.withDeadline} completed tickets that had a deadline were finished by it.`],
    ['Bugs logged', overall.bugsLogged, 'Bug fixes, issues and client concerns created in the period.'],
    ['Bugs fixed', overall.bugsFixed, 'Bugs that reached Verification in the period.'],
    ['Avg bug resolution (days)', num(overall.avgBugDays, 2), 'Average days from report to Verification, for bugs verified in the period.'],
    ['Client concerns raised', overall.clientConcerns, 'Concerns raised by clients in the Business Portal.'],
    ['Hours logged', Number(overall.hours.toFixed(1)), 'Time logged on tickets in the period.'],
    ['', '', ''],
    ['Snapshot now: total tickets', snapshot.total, 'All top-level tickets in scope, whenever they were created.'],
    ['Snapshot now: success (Completed)', snapshot.completed, 'Currently in Completed.'],
    ['Snapshot now: failure (Reverted)', snapshot.reverted, 'Currently in Reverted.'],
    ['Snapshot now: not started', snapshot.notStarted, 'Backlog, Task Breakdown or Todo.'],
    ['Snapshot now: in flight', inFlight, 'Everything else still being worked on.'],
    ['Snapshot now: completion rate', snapshot.total ? snapshot.completed / snapshot.total : 'n/a', 'Completed / all tickets.'],
  ];
  for (const [metric, value, note] of rows) {
    const row = summary.addRow({ metric, value, note });
    if (value instanceof Date) row.getCell('value').numFmt = DATETIME;
    if (['Success rate', 'Failure rate', 'On-time completions', 'Snapshot now: completion rate'].includes(metric) && typeof value === 'number') row.getCell('value').numFmt = PCT;
    if (metric.startsWith('SUCCESS')) row.getCell('value').font = { bold: true, color: { argb: 'FF15803D' } };
    if (metric.startsWith('FAILURE')) row.getCell('value').font = { bold: true, color: { argb: 'FFB91C1C' } };
  }
  summary.getRow(2).font = { bold: true };
  summary.getRow(2).getCell(1).font = { bold: true, size: 13 };

  // ---- Trend
  const firstActivity = items.length ? new Date(Math.min(...items.map((i) => i.t.createdAt.getTime()))) : null;
  const trend = sheet(wb, req.kind === 'monthly' ? 'By week' : 'By month', [{ header: 'Period', key: 'period', width: 30 }, ...METRIC_COLUMNS]);
  for (const b of buckets(req.kind, start, end, firstActivity)) {
    trend.addRow({ period: b.label, ...metricRow(metrics(items, logs, b.start, b.end, concerns)) });
  }

  // ---- By project
  const byProject = sheet(wb, 'By project', [
    { header: 'Project', key: 'project', width: 28 },
    ...METRIC_COLUMNS,
    { header: 'Now: total tickets', key: 'nowTotal', width: 16 },
    { header: 'Now: success', key: 'nowDone', width: 13 },
    { header: 'Now: failure', key: 'nowReverted', width: 13 },
    { header: 'Now: in progress', key: 'nowActive', width: 15 },
  ]);
  for (const p of projects) {
    const mine = items.filter((i) => i.t.projectId === p.id);
    const done = mine.filter((i) => i.t.status === 'COMPLETED').length;
    const rev = mine.filter((i) => i.t.status === 'REVERTED').length;
    byProject.addRow({
      project: p.name,
      ...metricRow(metrics(mine, logs.filter((l) => l.projectId === p.id), start, end, concerns.filter((c) => c.projectId === p.id))),
      nowTotal: mine.length,
      nowDone: done,
      nowReverted: rev,
      nowActive: mine.length - done - rev,
    });
  }

  // ---- By ticket type
  const byType = sheet(wb, 'By type', [
    { header: 'Ticket type', key: 'type', width: 24 },
    { header: 'Created', key: 'created', width: 12 },
    { header: 'Completed', key: 'completed', width: 12 },
    { header: 'Reverted events', key: 'reverted', width: 16 },
    { header: 'Avg resolution (days)', key: 'avg', width: 20, fmt: DEC },
  ]);
  const types = [...new Set(items.map((i) => i.t.taskType))].sort();
  for (const type of types) {
    const mine = items.filter((i) => i.t.taskType === type);
    const m = metrics(mine, [], start, end);
    byType.addRow({ type: TYPE_LABELS[type as WorkItemType] ?? type, created: m.created, completed: m.completed, reverted: m.revertEvents, avg: m.avgResolutionDays === null ? 'n/a' : Number(m.avgResolutionDays.toFixed(2)) });
  }

  // ---- By person (assignees) and QA
  const people = new Map<string, { name: string; assigned: number; completed: number; openNow: number; hours: number; verified: number; reverted: number }>();
  const person = (id: string, name: string) => {
    const p = people.get(id) ?? { name, assigned: 0, completed: 0, openNow: 0, hours: 0, verified: 0, reverted: 0 };
    people.set(id, p);
    return p;
  };
  for (const it of items) {
    const created = inRange(it.t.createdAt, start, end);
    const done = it.completedIn(start, end);
    for (const a of it.t.assignees) {
      const p = person(a.user.id, a.user.name);
      if (created) p.assigned++;
      if (done) p.completed++;
      if (it.t.status !== 'COMPLETED' && it.t.status !== 'REVERTED' && it.t.createdAt < end) p.openNow++;
    }
    for (const ev of it.t.statusEvents) {
      if (ev.changedBy.role !== 'QA' || !inRange(ev.changedAt, start, end)) continue;
      const p = person(ev.changedBy.id, ev.changedBy.name);
      if (ev.toStatus === 'VERIFICATION' || ev.toStatus === 'COMPLETED') p.verified++;
      if (ev.toStatus === 'REVERTED') p.reverted++;
    }
  }
  const hoursByUser = new Map<string, number>();
  for (const l of logs) hoursByUser.set(l.userId, (hoursByUser.get(l.userId) ?? 0) + l.minutes / 60);
  if (hoursByUser.size) {
    const users = await prisma.user.findMany({ where: { id: { in: [...hoursByUser.keys()] } }, select: { id: true, name: true } });
    for (const u of users) person(u.id, u.name);
  }
  const byPerson = sheet(wb, 'By person', [
    { header: 'Person', key: 'name', width: 26 },
    { header: 'Tickets assigned (created in period)', key: 'assigned', width: 24 },
    { header: 'Success: completed in period', key: 'completed', width: 22 },
    { header: 'Open now', key: 'openNow', width: 12 },
    { header: 'Hours logged', key: 'hours', width: 13, fmt: DEC },
    { header: 'QA: verified', key: 'verified', width: 13 },
    { header: 'QA: sent back', key: 'reverted', width: 13 },
  ]);
  for (const [id, p] of [...people.entries()].sort((a, b) => b[1].completed - a[1].completed)) {
    byPerson.addRow({ ...p, hours: req.viewerId && id !== req.viewerId ? 'n/a' : Number((hoursByUser.get(id) ?? 0).toFixed(1)) });
  }

  // ---- Time log against the 480-minute workday
  const timeLog = await getTimeLogReport(start, end, projectId, req.viewerId);
  const logPeople = sheet(wb, 'Time log - people', [
    { header: 'Person', key: 'name', width: 26 },
    { header: 'Days logged', key: 'days', width: 12 },
    { header: 'Total minutes', key: 'total', width: 14 },
    { header: 'Total hours', key: 'hours', width: 12, fmt: DEC },
    { header: 'Avg minutes / day', key: 'avg', width: 17, fmt: DEC },
    { header: `Complete days (${WORKDAY_MINUTES} min)`, key: 'complete', width: 22 },
    { header: 'Under days', key: 'under', width: 11 },
    { header: 'Over days', key: 'over', width: 11 },
    { header: 'Compliance', key: 'rate', width: 12, fmt: PCT },
    { header: 'Minutes by project', key: 'projects', width: 60 },
  ]);
  for (const p of timeLog.people) {
    logPeople.addRow({ name: p.userName, days: p.days, total: p.totalMinutes, hours: p.totalMinutes / 60, avg: Number(p.avgPerDay.toFixed(1)), complete: p.complete, under: p.under, over: p.over, rate: p.days ? p.complete / p.days : null, projects: p.byProject.map((b) => `${b.project}: ${b.minutes}`).join('; ') });
  }
  const logDays = sheet(wb, 'Time log - days', [
    { header: 'Date', key: 'date', width: 13 },
    { header: 'Person', key: 'name', width: 26 },
    { header: 'Minutes logged', key: 'total', width: 15 },
    { header: 'Workday target', key: 'target', width: 15 },
    { header: 'Still to log (negative = over)', key: 'gap', width: 26 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Minutes by project', key: 'projects', width: 60 },
  ]);
  for (const d of timeLog.days) {
    logDays.addRow({ date: d.date, name: d.userName, total: d.total, target: WORKDAY_MINUTES, gap: d.gap, status: d.status === 'complete' ? 'Complete' : d.status === 'under' ? 'Under' : 'Over', projects: d.byProject.map((b) => `${b.project}: ${b.minutes}`).join('; ') });
  }
  logDays.autoFilter = { from: 'A1', to: 'G1' };

  // ---- Status snapshot
  const statuses = sheet(wb, 'Status now', [{ header: 'Project', key: 'project', width: 28 }, ...ALL_STATUSES.map((s) => ({ header: STATUS_LABELS[s], key: s, width: 14 })), { header: 'Total', key: 'total', width: 10 }]);
  for (const p of projects) {
    const mine = items.filter((i) => i.t.projectId === p.id);
    const row: Record<string, string | number> = { project: p.name, total: mine.length };
    for (const s of ALL_STATUSES) row[s] = mine.filter((i) => i.t.status === s).length;
    statuses.addRow(row);
  }

  // ---- Sprints
  const sprintSheet = sheet(wb, 'Sprints', [
    { header: 'Sprint', key: 'name', width: 28 },
    { header: 'Project', key: 'project', width: 24 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Start', key: 'start', width: 13, fmt: 'yyyy-mm-dd' },
    { header: 'End', key: 'end', width: 13, fmt: 'yyyy-mm-dd' },
    { header: 'Completed on', key: 'completedAt', width: 16, fmt: 'yyyy-mm-dd' },
    { header: 'Tickets', key: 'total', width: 10 },
    { header: 'Done (reached end stage)', key: 'done', width: 22 },
    { header: 'Completion', key: 'pct', width: 12, fmt: PCT },
  ]);
  for (const s of sprints) {
    const doneStatuses = sprintDoneStatuses(s.endStage);
    const done = s.tasks.filter((t) => doneStatuses.includes(t.status)).length;
    sprintSheet.addRow({ name: s.name, project: s.project.name, status: s.status, start: s.startDate, end: s.endDate, completedAt: s.completedAt, total: s.tasks.length, done, pct: s.tasks.length ? done / s.tasks.length : null });
  }

  // ---- Development activity (GitHub)
  const dev = sheet(wb, 'Development', [
    { header: 'Project', key: 'project', width: 28 },
    { header: 'Branches', key: 'branches', width: 11 },
    { header: 'Commits', key: 'commits', width: 11 },
    { header: 'Pull requests', key: 'prs', width: 14 },
    { header: 'PRs merged', key: 'merged', width: 12 },
    { header: 'Deployments succeeded', key: 'depOk', width: 20 },
    { header: 'Deployments failed', key: 'depFail', width: 18 },
    { header: 'Deploy success rate', key: 'depRate', width: 18, fmt: PCT },
  ]);
  for (const p of projects) {
    const mine = devLinks.filter((l) => l.projectId === p.id);
    const depOk = mine.filter((l) => l.kind === 'DEPLOYMENT' && l.state === 'success').length;
    const depFail = mine.filter((l) => l.kind === 'DEPLOYMENT' && (l.state === 'failure' || l.state === 'error')).length;
    dev.addRow({
      project: p.name,
      branches: mine.filter((l) => l.kind === 'BRANCH').length,
      commits: new Set(mine.filter((l) => l.kind === 'COMMIT').map((l) => l.sha)).size,
      prs: mine.filter((l) => l.kind === 'PULL_REQUEST').length,
      merged: mine.filter((l) => l.kind === 'PULL_REQUEST' && l.state === 'merged').length,
      depOk,
      depFail,
      depRate: depOk + depFail ? depOk / (depOk + depFail) : null,
    });
  }

  // ---- Ticket detail
  const detail = sheet(wb, 'Tickets', [
    { header: 'Key', key: 'key', width: 12 },
    { header: 'Ticket', key: 'name', width: 44 },
    { header: 'Project', key: 'project', width: 24 },
    { header: 'Type', key: 'type', width: 18 },
    { header: 'Priority', key: 'priority', width: 10 },
    { header: 'Status now', key: 'status', width: 20 },
    { header: 'Created', key: 'created', width: 17, fmt: DATETIME },
    { header: 'Completed (in period)', key: 'completed', width: 20, fmt: DATETIME },
    { header: 'Reverted (times in period)', key: 'reverts', width: 20 },
    { header: 'Resolution (days)', key: 'days', width: 16, fmt: DEC },
    { header: 'Deadline', key: 'deadline', width: 13, fmt: 'yyyy-mm-dd' },
    { header: 'On time', key: 'onTime', width: 10 },
    { header: 'Assignees', key: 'assignees', width: 30 },
  ]);
  let written = 0;
  for (const it of items.sort((a, b) => b.t.createdAt.getTime() - a.t.createdAt.getTime())) {
    const created = inRange(it.t.createdAt, start, end);
    const done = it.completedIn(start, end);
    const reverts = it.revertsIn(start, end);
    if (!created && !done && !reverts) continue;
    if (written++ >= 20000) break;
    detail.addRow({
      key: taskKey(projectById.get(it.t.projectId)?.keyPrefix, it.t.number),
      name: it.t.name,
      project: projectById.get(it.t.projectId)?.name ?? '',
      type: TYPE_LABELS[it.t.taskType as WorkItemType] ?? it.t.taskType,
      priority: it.t.priority,
      status: STATUS_LABELS[it.t.status],
      created: it.t.createdAt,
      completed: done,
      reverts,
      days: done ? Number(((done.getTime() - it.t.createdAt.getTime()) / DAY).toFixed(1)) : null,
      deadline: it.t.deadline,
      onTime: done && it.t.deadline ? (done <= new Date(it.t.deadline.getTime() + DAY - 1) ? 'Yes' : 'No') : '',
      assignees: it.t.assignees.map((a) => a.user.name).join(', '),
    });
  }
  detail.autoFilter = { from: 'A1', to: 'M1' };

  if (req.includeBusiness) await addBusinessSheets(wb, req, projectById);
  return wb;
}

async function addBusinessSheets(wb: ExcelJS.Workbook, req: ReportRequest, projectById: Map<string, { name: string }>) {
  const { start, end, projectId } = req;
  const [leads, clients, invoices, subEvents] = await Promise.all([
    prisma.lead.findMany({ where: { createdAt: { gte: start, lt: end }, ...(projectId ? { projectId } : {}) }, select: { status: true, projectId: true } }),
    prisma.clientProfile.count({ where: { createdAt: { gte: start, lt: end }, ...(projectId ? { projectId } : {}) } }),
    prisma.invoice.findMany({
      where: { OR: [{ issueDate: { gte: start, lt: end } }, { paidAt: { gte: start, lt: end } }], ...(projectId ? { client: { projectId } } : {}) },
      select: { status: true, currency: true, issueDate: true, paidAt: true, items: { select: { quantity: true, unitAmount: true } } },
    }),
    prisma.subscriptionEvent.findMany({ where: { createdAt: { gte: start, lt: end }, ...(projectId ? { subscription: { client: { projectId } } } : {}) }, select: { type: true } }),
  ]);

  const leadSheet = sheet(wb, 'Business - leads', [
    { header: 'Project', key: 'project', width: 28 },
    { header: 'Received', key: 'total', width: 11 },
    { header: 'New', key: 'NEW', width: 9 },
    { header: 'Contacted', key: 'CONTACTED', width: 11 },
    { header: 'Qualified', key: 'QUALIFIED', width: 11 },
    { header: 'Success: won', key: 'WON', width: 13 },
    { header: 'Failure: lost', key: 'LOST', width: 13 },
    { header: 'Win rate', key: 'rate', width: 10, fmt: PCT },
  ]);
  const groups = new Map<string, typeof leads>();
  for (const l of leads) {
    const key = l.projectId ?? '';
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  const addLeadRow = (name: string, list: typeof leads) => {
    const count = (s: string) => list.filter((l) => l.status === s).length;
    leadSheet.addRow({ project: name, total: list.length, NEW: count('NEW'), CONTACTED: count('CONTACTED'), QUALIFIED: count('QUALIFIED'), WON: count('WON'), LOST: count('LOST'), rate: list.length ? count('WON') / list.length : null });
  };
  addLeadRow('All (by current status)', leads);
  for (const [id, list] of groups) addLeadRow(id ? projectById.get(id)?.name ?? 'Project' : 'aura website', list);

  const money = sheet(wb, 'Business - revenue', [
    { header: 'Currency', key: 'currency', width: 11 },
    { header: 'Invoiced (sent + paid)', key: 'invoiced', width: 22, fmt: '#,##0.00' },
    { header: 'Success: collected (paid)', key: 'paid', width: 24, fmt: '#,##0.00' },
    { header: 'Outstanding (sent, unpaid)', key: 'outstanding', width: 26, fmt: '#,##0.00' },
    { header: 'Void', key: 'void', width: 10 },
    { header: 'Drafts', key: 'drafts', width: 10 },
    { header: 'Collection rate', key: 'rate', width: 15, fmt: PCT },
  ]);
  const currencies = [...new Set(invoices.map((i) => i.currency))].sort();
  for (const cur of currencies) {
    const mine = invoices.filter((i) => i.currency === cur);
    const issued = mine.filter((i) => i.issueDate >= start && i.issueDate < end);
    const invoiced = issued.filter((i) => i.status === 'SENT' || i.status === 'PAID').reduce((s, i) => s + invoiceTotal(i.items), 0);
    const paid = mine.filter((i) => i.status === 'PAID' && i.paidAt && i.paidAt >= start && i.paidAt < end).reduce((s, i) => s + invoiceTotal(i.items), 0);
    const outstanding = issued.filter((i) => i.status === 'SENT').reduce((s, i) => s + invoiceTotal(i.items), 0);
    money.addRow({
      currency: cur,
      invoiced: invoiced / 100,
      paid: paid / 100,
      outstanding: outstanding / 100,
      void: issued.filter((i) => i.status === 'VOID').length,
      drafts: issued.filter((i) => i.status === 'DRAFT').length,
      rate: invoiced ? paid / invoiced : null,
    });
  }

  const sub = sheet(wb, 'Business - clients', [
    { header: 'Metric', key: 'metric', width: 34 },
    { header: 'Value', key: 'value', width: 12 },
  ]);
  sub.addRow({ metric: 'New client portals', value: clients });
  for (const [type, label] of [['STARTED', 'Subscriptions started'], ['UPGRADED', 'Upgrades'], ['DOWNGRADED', 'Downgrades'], ['CHANGED', 'Plan changes'], ['CANCELLED', 'Failure: cancellations'], ['REACTIVATED', 'Reactivations']] as const) {
    sub.addRow({ metric: label, value: subEvents.filter((e) => e.type === type).length });
  }
}
