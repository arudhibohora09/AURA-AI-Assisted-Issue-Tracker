import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { STATUS_ORDER, STATUS_LABELS } from '@/lib/statusFlow';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';
import HorizontalBarChart from '@/components/charts/HorizontalBarChart';
import TrendChart from '@/components/charts/TrendChart';

type Props = {
  currentUser: { name: string; role: string };
  kpis: { totalProjects: number; totalTasks: number; completedTasks: number; openTasks: number; reversionCount: number };
  statusBreakdown: { label: string; value: number }[];
  byProject: { label: string; value: number }[];
  completedTrend: { label: string; value: number }[];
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

  const [totalProjects, totalTasks, completedTasks, reversionCount, statusGroups, projectGroups, projects, completedEvents] =
    await Promise.all([
      prisma.project.count(),
      prisma.task.count(),
      prisma.task.count({ where: { status: 'COMPLETED' } }),
      prisma.taskStatusEvent.count({ where: { toStatus: 'REVERTED' } }),
      prisma.task.groupBy({ by: ['status'], _count: true }),
      prisma.task.groupBy({ by: ['projectId'], _count: true }),
      prisma.project.findMany({ select: { id: true, name: true } }),
      prisma.taskStatusEvent.findMany({
        where: { toStatus: 'COMPLETED', changedAt: { gte: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7 * 8) } },
        select: { changedAt: true },
      }),
    ]);

  const statusCountMap = new Map(statusGroups.map((g) => [g.status, g._count]));
  const statusBreakdown = STATUS_ORDER.map((s) => ({ label: STATUS_LABELS[s], value: statusCountMap.get(s) ?? 0 }));

  const projectNameMap = new Map(projects.map((p) => [p.id, p.name]));
  const byProject = projectGroups
    .map((g) => ({ label: projectNameMap.get(g.projectId) ?? 'Unknown', value: g._count }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  const weekBuckets = new Map<string, number>();
  const now = new Date();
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

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      kpis: {
        totalProjects,
        totalTasks,
        completedTasks,
        openTasks: totalTasks - completedTasks,
        reversionCount,
      },
      statusBreakdown,
      byProject,
      completedTrend,
    },
  };
};

export default function Dashboard({ currentUser, kpis, statusBreakdown, byProject, completedTrend }: Props) {
  return (
    <AppShell currentUser={currentUser}>
      <h1 style={{ color: COLORS.ink, marginTop: 0 }}>Dashboard</h1>

      <div style={kpiRowStyle}>
        <StatTile label="Projects" value={kpis.totalProjects} />
        <StatTile label="Total tickets" value={kpis.totalTasks} />
        <StatTile label="Completed" value={kpis.completedTasks} />
        <StatTile label="Open" value={kpis.openTasks} />
        <StatTile label="Reversions" value={kpis.reversionCount} />
      </div>

      <div style={chartsGridStyle}>
        <HorizontalBarChart title="Tickets by status" data={statusBreakdown} />
        <HorizontalBarChart title="Tickets by project" data={byProject} />
      </div>

      <div style={{ marginTop: 16 }}>
        <TrendChart title="Tickets completed per week (last 8 weeks)" data={completedTrend} />
      </div>
    </AppShell>
  );
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div style={tileStyle}>
      <div style={{ fontSize: 12, color: '#888' }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 600, color: COLORS.ink, fontFamily: 'var(--font-heading)' }}>{value}</div>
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
  borderRadius: 8,
  padding: '14px 16px',
};

const chartsGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
  gap: 16,
};
