import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { UserRole } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';
import Avatar from '@/components/Avatar';

type UserRow = { id: string; name: string; email: string; role: UserRole; isActive: boolean; avatarUrl?: string | null };

type Props = {
  currentUser: { id: string; name: string; role: string };
  users: UserRow[];
  query: string;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;
  if (session.user.role !== 'ADMIN') {
    return { redirect: { destination: '/dashboard', permanent: false } };
  }

  const query = typeof context.query.q === 'string' ? context.query.q.trim() : '';

  const users = await prisma.user.findMany({
    where: {
      role: { not: 'CLIENT' },
      ...(query
        ? { OR: [{ name: { contains: query, mode: 'insensitive' } }, { email: { contains: query, mode: 'insensitive' } }] }
        : {}),
    },
    orderBy: { name: 'asc' },
  });

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      users: users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, isActive: u.isActive, avatarUrl: u.avatarUrl })),
      query,
    },
  };
};

const ROLE_OPTIONS: UserRole[] = ['ADMIN', 'PROJECT_MANAGER', 'DEVELOPER', 'QA', 'SALES', 'BUSINESS_MANAGER'];
const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Admin',
  PROJECT_MANAGER: 'Project Manager',
  DEVELOPER: 'Developer',
  QA: 'QA',
  SALES: 'BD',
  BUSINESS_MANAGER: 'Business Manager',
  CLIENT: 'Client', // not selectable here — client accounts are created via the Business Directory
};

export default function AdminUsers({ currentUser, users: initialUsers, query }: Props) {
  const [users, setUsers] = useState(initialUsers);
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');

  // A new search navigates to this same route with a different `?q=`, re-running
  // getServerSideProps — resync local state from the freshly filtered results.
  useEffect(() => {
    setUsers(initialUsers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('DEVELOPER');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newCredentials, setNewCredentials] = useState<{ name: string; email: string; password: string } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');

  async function createUser(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to create user');
        return;
      }
      setUsers((prev) => [...prev, data.user].sort((a, b) => a.name.localeCompare(b.name)));
      setNewCredentials({ name: data.user.name, email: data.user.email, password: data.temporaryPassword });
      setName('');
      setEmail('');
      setRole('DEVELOPER');
    } catch {
      setError('Network error');
    } finally {
      setCreating(false);
    }
  }

  async function updateUser(id: string, patch: { name?: string; email?: string; role?: UserRole; isActive?: boolean }) {
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to update user');
        return false;
      }
      setUsers((prev) => prev.map((u) => (u.id === id ? data.user : u)));
      return true;
    } catch {
      setError('Network error');
      return false;
    }
  }

  function startEdit(u: UserRow) {
    setEditingId(u.id);
    setEditName(u.name);
    setEditEmail(u.email);
    setError(null);
  }

  async function saveEdit(id: string) {
    const ok = await updateUser(id, { name: editName.trim(), email: editEmail.trim() });
    if (ok) setEditingId(null);
  }

  async function deleteUser(u: UserRow) {
    if (!window.confirm(`Delete ${u.name}? This can't be undone.`)) return;
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Failed to delete user');
        return;
      }
      setUsers((prev) => prev.filter((row) => row.id !== u.id));
    } catch {
      setError('Network error');
    }
  }

  async function resetPassword(u: UserRow) {
    if (!window.confirm(`Generate a new password for ${u.name}? Their current password will stop working.`)) return;
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${u.id}/reset-password`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to reset password');
        return;
      }
      setNewCredentials({ name: u.name, email: u.email, password: data.temporaryPassword });
    } catch {
      setError('Network error');
    }
  }

  return (
    <AppShell currentUser={currentUser}>
      <h1 style={{ color: COLORS.ink, margin: 0, fontSize: 36 }}>Users</h1>
      <p style={{ color: '#4a4768', fontSize: 13, margin: '4px 0 0' }}>
        {users.length} {users.length === 1 ? 'person' : 'people'} · create accounts and manage access levels.
      </p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 16 }}>
        {(['ALL', ...ROLE_OPTIONS] as const).map((r) => (
          <button key={r} type="button" onClick={() => setRoleFilter(r)} style={rolePill(roleFilter === r)}>
            {r === 'ALL' ? 'All' : ROLE_LABELS[r]} <span style={{ opacity: 0.7 }}>{r === 'ALL' ? users.length : users.filter((u) => u.role === r).length}</span>
          </button>
        ))}
      </div>

      {query && (
        <p style={{ color: '#888', fontSize: 13 }}>
          Showing users matching &ldquo;{query}&rdquo; —{' '}
          <Link href="/admin/users" title="Clear the search">
            clear
          </Link>
        </p>
      )}

      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>{error}</p>
      )}

      {newCredentials && (
        <div style={credentialsBannerStyle}>
          <strong>{newCredentials.name}</strong>&rsquo;s password is ready — share these credentials now, it won&rsquo;t be shown again:
          <div style={{ marginTop: 6, fontFamily: 'monospace', fontSize: 13 }}>
            Email: {newCredentials.email}
            <br />
            Password: {newCredentials.password}
          </div>
          <button style={dismissButtonStyle} onClick={() => setNewCredentials(null)} title="Dismiss this message">
            Dismiss
          </button>
        </div>
      )}

      <form onSubmit={createUser} style={createFormStyle}>
        <input
          style={inputStyle}
          placeholder="Full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          style={inputStyle}
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <select style={inputStyle} value={role} onChange={(e) => setRole(e.target.value as UserRole)} title="Choose a role for this account">
          {ROLE_OPTIONS.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        <button type="submit" disabled={creating} style={addButtonStyle} title="Create this user account">
          {creating ? 'Creating…' : '+ Create account'}
        </button>
      </form>

      <div style={tableWrapStyle}>
      <table style={tableStyle}>
        <thead>
          <tr>
            <th style={thStyle}>Name</th>
            <th style={thStyle}>Email</th>
            <th style={thStyle}>Role</th>
            <th style={thStyle}>Active</th>
            <th style={thStyle}></th>
          </tr>
        </thead>
        <tbody>
          {users.filter((u) => roleFilter === 'ALL' || u.role === roleFilter).map((u) => {
            const isSelf = u.id === currentUser.id;
            const isEditing = editingId === u.id;
            return (
              <tr key={u.id}>
                <td style={tdStyle}>
                  {isEditing ? (
                    <input style={editInputStyle} value={editName} onChange={(e) => setEditName(e.target.value)} />
                  ) : (
                    <Link href={`/users/${u.id}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 700, color: 'inherit', textDecoration: 'none' }} title={`Open ${u.name}'s profile`}>
                      <Avatar name={u.name} src={u.avatarUrl} size={34} />
                      {u.name}
                    </Link>
                  )}
                </td>
                <td style={tdStyle}>
                  {isEditing ? (
                    <input style={editInputStyle} value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
                  ) : (
                    u.email
                  )}
                </td>
                <td style={tdStyle}>
                  <select
                    style={{ ...roleSelectStyle, opacity: isSelf ? 0.6 : 1, cursor: isSelf ? 'not-allowed' : 'pointer' }}
                    value={u.role}
                    disabled={isSelf}
                    title={isSelf ? "You can't change your own role" : undefined}
                    onChange={(e) => updateUser(u.id, { role: e.target.value as UserRole })}
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </td>
                <td style={tdStyle}>
                  <button
                    role="switch"
                    aria-checked={u.isActive}
                    onClick={() => updateUser(u.id, { isActive: !u.isActive })}
                    disabled={isSelf && u.isActive}
                    title={isSelf && u.isActive ? "You can't deactivate your own account" : u.isActive ? 'Deactivate' : 'Activate'}
                    style={{
                      ...switchTrackStyle,
                      background: u.isActive ? COLORS.primary : '#ccc',
                      cursor: isSelf && u.isActive ? 'not-allowed' : 'pointer',
                      opacity: isSelf && u.isActive ? 0.6 : 1,
                    }}
                  >
                    <span style={{ ...switchThumbStyle, left: u.isActive ? 20 : 2 }} />
                  </button>
                </td>
                <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                  {isEditing ? (
                    <>
                      <button style={linkButtonStyle} onClick={() => saveEdit(u.id)} title={`Save changes to ${u.name}`}>
                        Save
                      </button>
                      <button style={linkButtonStyle} onClick={() => setEditingId(null)} title="Cancel editing">
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button style={linkButtonStyle} onClick={() => startEdit(u)} title={`Edit ${u.name}`}>
                        Edit
                      </button>
                      <button style={linkButtonStyle} onClick={() => resetPassword(u)} title={`Generate a new password for ${u.name}`}>
                        Reset password
                      </button>
                      <button
                        style={{ ...linkButtonStyle, color: COLORS.danger }}
                        onClick={() => deleteUser(u)}
                        disabled={isSelf}
                        title={isSelf ? "You can't delete your own account" : undefined}
                      >
                        Delete
                      </button>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
          {users.length === 0 && (
            <tr>
              <td style={tdStyle} colSpan={5}>
                {query ? `No users match "${query}".` : 'No users yet.'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
    </AppShell>
  );
}

const createFormStyle: CSSProperties = {
  display: 'flex',
  gap: 8,
  marginTop: 16,
  flexWrap: 'wrap',
};

const inputStyle: CSSProperties = {
  padding: '10px 14px',
  borderRadius: 12,
  border: `1px solid ${COLORS.border}`,
  fontSize: 13,
  background: '#fff',
};

const editInputStyle: CSSProperties = {
  padding: '5px 8px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  fontSize: 13,
  width: '100%',
};

const addButtonStyle: CSSProperties = {
  padding: '10px 20px',
  borderRadius: 999,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
  fontSize: 13,
  fontWeight: 700,
  boxShadow: '0 10px 24px rgba(91,75,255,0.3)',
};

const credentialsBannerStyle: CSSProperties = {
  marginTop: 16,
  padding: '12px 14px',
  borderRadius: 8,
  background: '#ECFDF5',
  border: '1px solid #A7F3D0',
  fontSize: 13,
  color: '#065F46',
};

const dismissButtonStyle: CSSProperties = {
  marginTop: 8,
  border: 'none',
  background: 'none',
  color: '#065F46',
  textDecoration: 'underline',
  cursor: 'pointer',
  fontSize: 12,
  padding: 0,
};

const tableStyle: CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
};

const tableWrapStyle: CSSProperties = {
  marginTop: 16,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 20,
  overflow: 'auto',
};


function rolePill(on: boolean): CSSProperties {
  return { padding: '8px 16px', borderRadius: 999, border: `1px solid ${on ? COLORS.primary : COLORS.border}`, background: on ? COLORS.primary : '#fff', color: on ? '#fff' : COLORS.ink, fontSize: 12, fontWeight: 700, cursor: 'pointer', font: 'inherit' };
}

const thStyle: CSSProperties = {
  textAlign: 'left',
  fontSize: 10,
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
  color: '#6c68a0',
  padding: '10px 12px',
  borderBottom: `1px solid ${COLORS.border}`,
};

const tdStyle: CSSProperties = {
  padding: '10px 12px',
  borderBottom: `1px solid ${COLORS.border}`,
  fontSize: 13,
};

const roleSelectStyle: CSSProperties = {
  padding: '5px 10px',
  borderRadius: 999,
  border: 'none',
  background: '#ecebff',
  color: COLORS.primary,
  fontWeight: 700,
  fontSize: 11,
};

const switchTrackStyle: CSSProperties = {
  position: 'relative',
  width: 40,
  height: 22,
  borderRadius: 11,
  border: 'none',
  padding: 0,
};

const switchThumbStyle: CSSProperties = {
  position: 'absolute',
  top: 2,
  width: 18,
  height: 18,
  borderRadius: '50%',
  background: '#fff',
  transition: 'left 0.15s ease',
  boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
};

const linkButtonStyle: CSSProperties = {
  border: `1px solid ${COLORS.border}`,
  background: '#fff',
  color: COLORS.ink,
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: 700,
  padding: '6px 12px',
  borderRadius: 999,
  marginLeft: 6,
};
