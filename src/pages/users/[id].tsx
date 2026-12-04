import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { isStaff, requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import { STATUS_LABELS } from '@/lib/statusFlow';
import { useFormatDate } from '@/hooks/useCalendarMode';
import AppShell from '@/components/AppShell';
import Avatar from '@/components/Avatar';
import PhotoUpload from '@/components/PhotoUpload';

type Props = {
  currentUser: { id: string; name: string; role: string };
  profile: {
    id: string;
    name: string;
    role: string;
    email: string;
    contactEmail: string | null;
    avatarUrl: string | null;
    isActive: boolean;
    joinedAt: string;
  };
  projects: { slug: string; name: string; role: string }[];
  openTasks: { id: string; number: number; name: string; status: string; projectSlug: string; projectName: string }[];
  stats: { open: number; completed: number };
  canEdit: boolean;
};

const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Admin',
  PROJECT_MANAGER: 'Project manager',
  DEVELOPER: 'Developer',
  QA: 'QA',
  SALES: 'BD',
  BUSINESS_MANAGER: 'Business Manager',
  LEAD: 'Lead',
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const param = context.params?.id;
  if (typeof param !== 'string') return { notFound: true };
  const userId = param === 'me' ? session.user.id : param;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !isStaff(user.role)) return { notFound: true };

  const assigned = { assignees: { some: { userId: user.id } }, parentTaskId: null };
  const [memberships, openTasks, open, completed] = await Promise.all([
    prisma.projectMember.findMany({ where: { userId: user.id }, include: { project: true }, orderBy: { createdAt: 'asc' } }),
    prisma.task.findMany({
      where: { ...assigned, status: { not: 'COMPLETED' } },
      orderBy: { number: 'desc' },
      take: 10,
      select: { id: true, number: true, name: true, status: true, project: { select: { slug: true, name: true } } },
    }),
    prisma.task.count({ where: { ...assigned, status: { not: 'COMPLETED' } } }),
    prisma.task.count({ where: { ...assigned, status: 'COMPLETED' } }),
  ]);

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      profile: {
        id: user.id,
        name: user.name,
        role: user.role,
        email: user.email,
        contactEmail: user.contactEmail,
        avatarUrl: user.avatarUrl,
        isActive: user.isActive,
        joinedAt: user.createdAt.toISOString(),
      },
      projects: memberships.map((m) => ({ slug: m.project.slug, name: m.project.name, role: m.role })),
      openTasks: openTasks.map((t) => ({ id: t.id, number: t.number, name: t.name, status: t.status, projectSlug: t.project.slug, projectName: t.project.name })),
      stats: { open, completed },
      canEdit: session.user.id === user.id || session.user.role === 'ADMIN',
    },
  };
};

export default function UserProfile({ currentUser, profile, projects, openTasks, stats, canEdit }: Props) {
  const fmt = useFormatDate();
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const isSelf = currentUser.id === profile.id;

  return (
    <AppShell currentUser={currentUser}>
      <div style={{ ...cardStyle, display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap' }}>
        <Avatar name={profile.name} src={avatarUrl} size={120} style={{ boxShadow: `0 0 0 3px #fff, 0 0 0 6px ${COLORS.mint}` }} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <h1 style={{ margin: 0, color: COLORS.ink, fontSize: 32 }}>{profile.name}</h1>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
            <span style={roleBadgeStyle}>{ROLE_LABELS[profile.role] ?? profile.role}</span>
            {!profile.isActive && <span style={{ ...roleBadgeStyle, background: COLORS.dangerBg, color: COLORS.danger }}>Inactive</span>}
            {isSelf && <span style={{ fontSize: 12, color: '#888' }}>This is you</span>}
          </div>
          <dl style={detailsStyle}>
            <dt>Login</dt>
            <dd>{profile.email}</dd>
            {profile.contactEmail && (
              <>
                <dt>Email</dt>
                <dd>{profile.contactEmail}</dd>
              </>
            )}
            <dt>Member since</dt>
            <dd>{fmt(profile.joinedAt.slice(0, 10))}</dd>
          </dl>
          {canEdit && (
            <div style={{ marginTop: 12 }}>
              <PhotoUpload target="user" id={profile.id} hasPhoto={Boolean(avatarUrl)} label="profile photo" onChange={setAvatarUrl} />
            </div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <div style={statStyle}>
            <b style={{ fontSize: 28, color: COLORS.primary }}>{stats.open}</b>
            <span>open tasks</span>
          </div>
          <div style={statStyle}>
            <b style={{ fontSize: 28, color: COLORS.mintText }}>{stats.completed}</b>
            <span>completed</span>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginTop: 16 }}>
        <section style={cardStyle}>
          <h2 style={h2Style}>Projects ({projects.length})</h2>
          {projects.length === 0 && <p style={mutedStyle}>Not on any project roster yet.</p>}
          {projects.map((p) => (
            <Link key={p.slug} href={`/projects/${p.slug}`} style={rowLinkStyle}>
              <span>{p.name}</span>
              <span style={{ fontSize: 11, color: '#888' }}>{ROLE_LABELS[p.role] ?? p.role}</span>
            </Link>
          ))}
        </section>

        <section style={cardStyle}>
          <h2 style={h2Style}>Open tasks ({stats.open})</h2>
          {openTasks.length === 0 && <p style={mutedStyle}>Nothing assigned right now.</p>}
          {openTasks.map((t) => (
            <Link key={t.id} href={`/projects/${t.projectSlug}/tasks/${t.id}`} style={rowLinkStyle}>
              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                <span style={{ color: '#aaa' }}>#{t.number}</span> {t.name}
                <div style={{ fontSize: 11, color: '#888' }}>{t.projectName}</div>
              </span>
              <span style={{ fontSize: 11, color: '#888', whiteSpace: 'nowrap' }}>{STATUS_LABELS[t.status as keyof typeof STATUS_LABELS] ?? t.status}</span>
            </Link>
          ))}
          {stats.open > openTasks.length && <p style={mutedStyle}>Showing the latest {openTasks.length}.</p>}
        </section>
      </div>
    </AppShell>
  );
}

const cardStyle: CSSProperties = { background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 22 };
const h2Style: CSSProperties = { fontSize: 16, color: COLORS.ink, margin: '0 0 10px' };
const mutedStyle: CSSProperties = { color: '#aaa', fontSize: 13, margin: '6px 0' };
const roleBadgeStyle: CSSProperties = { fontSize: 12, fontWeight: 700, padding: '3px 12px', borderRadius: 999, background: COLORS.mintTint, color: COLORS.mintText };
const detailsStyle: CSSProperties = { display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 14px', margin: '14px 0 0', fontSize: 13, color: '#4a4768' };
const statStyle: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '12px 18px', borderRadius: 14, background: '#f6f6fb', fontSize: 12, color: '#6c68a0' };
const rowLinkStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 10,
  padding: '8px 12px',
  marginTop: 6,
  border: `1px solid ${COLORS.border}`,
  borderRadius: 10,
  color: COLORS.ink,
  textDecoration: 'none',
  fontSize: 14,
};
