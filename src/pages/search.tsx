import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { STATUS_LABELS } from '@/lib/statusFlow';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';

type ResultRow = {
  id: string;
  name: string;
  status: TaskStatus;
  projectName: string;
  projectSlug: string;
};

type Props = {
  currentUser: { name: string; role: string };
  q: string;
  results: ResultRow[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const q = typeof context.query.q === 'string' ? context.query.q.trim() : '';

  const tasks = q
    ? await prisma.task.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { project: true },
      })
    : [];

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      q,
      results: tasks.map((t) => ({
        id: t.id,
        name: t.name,
        status: t.status,
        projectName: t.project.name,
        projectSlug: t.project.slug,
      })),
    },
  };
};

export default function Search({ currentUser, q, results }: Props) {
  return (
    <AppShell currentUser={currentUser}>
      <h1 style={{ color: COLORS.ink, marginTop: 0 }}>Search</h1>
      {q ? (
        <p style={{ color: '#666' }}>
          {results.length} result{results.length === 1 ? '' : 's'} for &ldquo;{q}&rdquo;
        </p>
      ) : (
        <p style={{ color: '#666' }}>Type something into the search box above.</p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {results.map((r) => (
          <Link key={r.id} href={`/projects/${r.projectSlug}/tasks/${r.id}`} style={rowStyle}>
            <div style={{ fontWeight: 600, color: COLORS.ink }}>{r.name}</div>
            <div style={{ color: '#888', fontSize: 13 }}>
              {r.projectName} · {STATUS_LABELS[r.status]}
            </div>
          </Link>
        ))}
      </div>
    </AppShell>
  );
}

const rowStyle: CSSProperties = {
  display: 'block',
  padding: '10px 14px',
  borderRadius: 8,
  border: `1px solid ${COLORS.border}`,
  background: '#fff',
  color: 'inherit',
  textDecoration: 'none',
};
