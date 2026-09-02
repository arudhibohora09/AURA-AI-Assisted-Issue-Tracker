import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';

type ProjectRow = {
  id: string;
  name: string;
  slug: string;
  clientName: string;
  taskCount: number;
};

type Props = {
  currentUser: { name: string; role: string };
  projects: ProjectRow[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const projects = await prisma.project.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { tasks: true } } },
  });

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        clientName: p.clientName,
        taskCount: p._count.tasks,
      })),
    },
  };
};

export default function Projects({ currentUser, projects }: Props) {
  return (
    <AppShell currentUser={currentUser}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 style={{ color: COLORS.ink, margin: 0 }}>Projects</h1>
        <Link href="/projects/new" style={addButtonStyle}>
          + Add Project
        </Link>
      </div>
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', marginTop: 16 }}>
        {projects.map((p) => (
          <Link key={p.id} href={`/projects/${p.slug}`} style={cardStyle}>
            <div style={{ fontWeight: 600 }}>{p.name}</div>
            <div style={{ color: '#888', fontSize: 13 }}>{p.clientName}</div>
            <div style={{ color: '#888', fontSize: 13, marginTop: 8 }}>{p.taskCount} tasks</div>
          </Link>
        ))}
      </div>
    </AppShell>
  );
}

const cardStyle: CSSProperties = {
  display: 'block',
  padding: '14px 16px',
  borderRadius: 8,
  border: `1px solid ${COLORS.border}`,
  background: '#fff',
  color: 'inherit',
  textDecoration: 'none',
};

const addButtonStyle: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
  textDecoration: 'none',
  fontSize: 14,
};
