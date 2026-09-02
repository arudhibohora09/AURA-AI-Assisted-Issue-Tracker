import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';

type ReportRow = {
  id: string;
  name: string;
  slug: string;
  clientName: string;
  createdAt: string;
  taskCount: number;
  completedCount: number;
};

type Props = {
  currentUser: { name: string; role: string };
  from: string;
  to: string;
  rows: ReportRow[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const from = typeof context.query.from === 'string' ? context.query.from : '';
  const to = typeof context.query.to === 'string' ? context.query.to : '';

  const where: { createdAt?: { gte?: Date; lte?: Date } } = {};
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(`${from}T00:00:00`);
    if (to) where.createdAt.lte = new Date(`${to}T23:59:59`);
  }

  const projects = await prisma.project.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: { tasks: { select: { status: true } } },
  });

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      from,
      to,
      rows: projects.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        clientName: p.clientName,
        createdAt: p.createdAt.toISOString(),
        taskCount: p.tasks.length,
        completedCount: p.tasks.filter((t) => t.status === 'COMPLETED').length,
      })),
    },
  };
};

export default function Reports({ currentUser, from: initialFrom, to: initialTo, rows }: Props) {
  const router = useRouter();
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);

  function applyFilter(e: FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    router.push(`/reports${params.toString() ? `?${params.toString()}` : ''}`);
  }

  function clearFilter() {
    setFrom('');
    setTo('');
    router.push('/reports');
  }

  return (
    <AppShell currentUser={currentUser}>
      <h1 style={{ color: COLORS.ink, marginTop: 0 }}>Project Report</h1>
      <p style={{ color: '#666', marginTop: -8 }}>When each project was created, and how its tickets are progressing.</p>

      <form onSubmit={applyFilter} style={filterRowStyle}>
        <label style={filterLabelStyle}>
          From
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={dateInputStyle} />
        </label>
        <label style={filterLabelStyle}>
          To
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={dateInputStyle} />
        </label>
        <button type="submit" style={applyButtonStyle}>
          Apply
        </button>
        {(initialFrom || initialTo) && (
          <button type="button" style={clearButtonStyle} onClick={clearFilter}>
            Clear
          </button>
        )}
      </form>

      <div style={{ overflowX: 'auto', marginTop: 16 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: `2px solid ${COLORS.border}` }}>
              <th style={cellStyle}>Project</th>
              <th style={cellStyle}>Client</th>
              <th style={cellStyle}>Created</th>
              <th style={cellStyle}>Tickets</th>
              <th style={cellStyle}>Completed</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} style={{ borderBottom: `1px solid ${COLORS.border}` }}>
                <td style={cellStyle}>
                  <Link href={`/projects/${r.slug}`} style={{ color: COLORS.ink, fontWeight: 600, textDecoration: 'none' }}>
                    {r.name}
                  </Link>
                </td>
                <td style={cellStyle}>{r.clientName}</td>
                <td style={cellStyle}>{new Date(r.createdAt).toLocaleString()}</td>
                <td style={cellStyle}>{r.taskCount}</td>
                <td style={cellStyle}>{r.completedCount}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td style={cellStyle} colSpan={5}>
                  No projects in this date range.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}

const filterRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'flex-end',
  gap: 12,
  marginTop: 16,
  padding: 14,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
};

const filterLabelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: '#666' };
const dateInputStyle: CSSProperties = { padding: '7px 10px', borderRadius: 6, border: `1px solid ${COLORS.border}` };

const applyButtonStyle: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
};

const clearButtonStyle: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  background: '#fff',
  color: '#666',
  cursor: 'pointer',
};

const cellStyle: CSSProperties = { padding: '8px 12px', verticalAlign: 'top' };
