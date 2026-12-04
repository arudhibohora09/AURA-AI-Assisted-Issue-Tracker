import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { ProjectRole } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { teamAccess } from '@/lib/projectTeam';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';

type Member = { id: string; role: ProjectRole; userId: string; name: string; email: string };
type ActiveUser = { id: string; name: string; email: string };

type Props = {
  currentUser: { name: string; role: string };
  project: { id: string; slug: string; name: string };
  members: Member[];
  activeUsers: ActiveUser[];
  canManage: boolean;
  /** A project lead manages developers and QA but cannot assign leads. */
  canAssignLead: boolean;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const access = await teamAccess(session.user, project.id);
  const canManage = access !== 'none';

  const [members, activeUsers] = await Promise.all([
    prisma.projectMember.findMany({ where: { projectId: project.id }, include: { user: true }, orderBy: { createdAt: 'asc' } }),
    canManage
      ? prisma.user.findMany({ where: { isActive: true, role: { not: 'CLIENT' } }, orderBy: { name: 'asc' } })
      : Promise.resolve([]),
  ]);

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      project: { id: project.id, slug: project.slug, name: project.name },
      members: members.map((m) => ({ id: m.id, role: m.role, userId: m.user.id, name: m.user.name, email: m.user.email })),
      activeUsers: activeUsers.map((u) => ({ id: u.id, name: u.name, email: u.email })),
      canManage,
      canAssignLead: access === 'full',
    },
  };
};

const ROLE_ORDER: ProjectRole[] = ['LEAD', 'QA', 'DEVELOPER'];
const ROLE_LABELS: Record<ProjectRole, string> = { LEAD: 'Lead', QA: 'QA', DEVELOPER: 'Developers' };

function initials(name: string) {
  return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

export default function ProjectTeam({ currentUser, project, members: initialMembers, activeUsers, canManage, canAssignLead }: Props) {
  const [members, setMembers] = useState(initialMembers);
  const [userId, setUserId] = useState(activeUsers[0]?.id ?? '');
  const [role, setRole] = useState<ProjectRole>('DEVELOPER');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byRole = new Map<ProjectRole, Member[]>();
  for (const r of ROLE_ORDER) byRole.set(r, []);
  for (const m of members) byRole.get(m.role)?.push(m);

  async function addMember(e: FormEvent) {
    e.preventDefault();
    if (!userId) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to add member');
        return;
      }
      setMembers((prev) => [...prev.filter((m) => m.userId !== data.member.userId), data.member]);
    } catch {
      setError('Network error');
    } finally {
      setSaving(false);
    }
  }

  async function changeRole(memberId: string, newRole: ProjectRole) {
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/members/${memberId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newRole }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to update role');
        return;
      }
      setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, role: data.member.role } : m)));
    } catch {
      setError('Network error');
    }
  }

  async function removeMember(memberId: string) {
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/members/${memberId}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Failed to remove member');
        return;
      }
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
    } catch {
      setError('Network error');
    }
  }

  return (
    <AppShell currentUser={currentUser} project={project}>
      <Link href={`/projects/${project.slug}`} style={{ color: COLORS.primaryDark, fontSize: 13 }} title={`Back to ${project.name}`}>
        ← {project.name}
      </Link>
      <h1 style={{ color: COLORS.ink, marginTop: 4 }}>{project.name} Team</h1>

      <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>
        {byRole.get('LEAD')!.length > 0 ? `Project lead: ${byRole.get('LEAD')!.map((m) => m.name).join(', ')}. ` : 'No project lead yet. '}
        {canAssignLead
          ? 'Add people below; set someone’s role to Lead to make them the project lead.'
          : canManage
            ? 'You lead this project: add or remove developers and QA below.'
            : 'Only an admin, a project manager or this project’s lead can change the team.'}
      </p>

      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>{error}</p>
      )}

      {canManage && (
        <form onSubmit={addMember} style={addFormStyle}>
          <select value={userId} onChange={(e) => setUserId(e.target.value)} style={selectStyle} title="Choose a user to add">
            {activeUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </select>
          <select value={role} onChange={(e) => setRole(e.target.value as ProjectRole)} style={selectStyle} title="Choose a project role">
            {ROLE_ORDER.filter((r) => canAssignLead || r !== 'LEAD').map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          <button type="submit" disabled={saving} style={addButtonStyle} title="Add this user to the project team">
            {saving ? 'Adding…' : 'Add to team'}
          </button>
        </form>
      )}

      <div style={{ display: 'grid', gap: 20, marginTop: 20, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        {ROLE_ORDER.map((r) => (
          <div key={r}>
            <h3 style={{ fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.4, color: '#666' }}>{ROLE_LABELS[r]}</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
              {(byRole.get(r) ?? []).map((m) => (
                <div key={m.id} style={memberCardStyle}>
                  <div style={avatarStyle}>{initials(m.name)}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{m.name}</div>
                    <div style={{ color: '#888', fontSize: 12 }}>{m.email}</div>
                  </div>
                  {canManage && (canAssignLead || m.role !== 'LEAD') && (
                    <select value={m.role} onChange={(e) => changeRole(m.id, e.target.value as ProjectRole)} style={{ ...selectStyle, padding: '4px 6px', fontSize: 12 }} title="Change this person's project role" aria-label={`Role for ${m.name}`}>
                      {ROLE_ORDER.filter((x) => canAssignLead || x !== 'LEAD').map((x) => (
                        <option key={x} value={x}>
                          {x === 'DEVELOPER' ? 'Developer' : ROLE_LABELS[x]}
                        </option>
                      ))}
                    </select>
                  )}
                  {canManage && (canAssignLead || m.role !== 'LEAD') && (
                    <button onClick={() => removeMember(m.id)} style={removeButtonStyle} title="Remove from project">
                      ×
                    </button>
                  )}
                </div>
              ))}
              {(byRole.get(r) ?? []).length === 0 && <div style={{ color: '#aaa', fontSize: 12 }}>No one yet</div>}
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}

const addFormStyle: CSSProperties = {
  display: 'flex',
  gap: 8,
  marginTop: 16,
  flexWrap: 'wrap',
};

const selectStyle: CSSProperties = {
  padding: '8px 10px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  fontSize: 13,
};

const addButtonStyle: CSSProperties = {
  padding: '8px 14px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
  fontSize: 13,
};

const memberCardStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '8px 10px',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  background: '#fff',
};

const avatarStyle: CSSProperties = {
  width: 30,
  height: 30,
  borderRadius: '50%',
  background: COLORS.ink,
  color: '#fff',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: 11,
  fontWeight: 700,
  flexShrink: 0,
};

const removeButtonStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  color: COLORS.danger,
  fontSize: 18,
  lineHeight: 1,
  cursor: 'pointer',
  padding: '0 4px',
};
