import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';
import Avatar from '@/components/Avatar';

type ClientRow = {
  id: string;
  companyName: string;
  phone: string | null;
  logoUrl?: string | null;
  contactAvatarUrl?: string | null;
  contactName: string;
  email: string;
  isActive: boolean;
  projectId: string;
  projectName: string;
};

type ProjectOption = { id: string; name: string };

type Props = {
  currentUser: { id: string; name: string; role: string };
  clients: ClientRow[];
  projects: ProjectOption[];
  query: string;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (session.user.role !== 'ADMIN') {
    return { redirect: { destination: '/business/team/leads', permanent: false } };
  }

  const query = typeof context.query.q === 'string' ? context.query.q.trim() : '';

  const [profiles, projects] = await Promise.all([
    prisma.clientProfile.findMany({
      where: query
        ? {
            OR: [
              { companyName: { contains: query, mode: 'insensitive' } },
              { phone: { contains: query, mode: 'insensitive' } },
              { user: { name: { contains: query, mode: 'insensitive' } } },
              { user: { email: { contains: query, mode: 'insensitive' } } },
              { project: { name: { contains: query, mode: 'insensitive' } } },
            ],
          }
        : undefined,
      include: { user: true, project: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.project.findMany({ orderBy: { name: 'asc' } }),
  ]);

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      clients: profiles.map((p) => ({
        id: p.id,
        companyName: p.companyName,
        phone: p.phone,
        logoUrl: p.logoUrl,
        contactAvatarUrl: p.user.avatarUrl,
        contactName: p.user.name,
        email: p.user.email,
        isActive: p.user.isActive,
        projectId: p.projectId,
        projectName: p.project.name,
      })),
      projects: projects.map((p) => ({ id: p.id, name: p.name })),
      query,
    },
  };
};

export default function AdminBusinessDirectory({ currentUser, clients: initialClients, projects, query }: Props) {
  const [clients, setClients] = useState(initialClients);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'OFF'>('ALL');

  // A new search navigates to this same route with a different `?q=`, re-running
  // getServerSideProps — resync local state from the freshly filtered results.
  useEffect(() => {
    setClients(initialClients);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newCredentials, setNewCredentials] = useState<{ name: string; email: string; password: string } | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContactName, setEditContactName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCompanyName, setEditCompanyName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editProjectId, setEditProjectId] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);

  async function createClient(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/business', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), companyName: companyName.trim(), phone: phone.trim(), projectId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to create client account');
        return;
      }
      setClients((prev) => [data.client, ...prev]);
      setNewCredentials({ name: data.client.contactName, email: data.client.email, password: data.temporaryPassword });
      setName('');
      setEmail('');
      setCompanyName('');
      setPhone('');
    } catch {
      setError('Network error');
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(client: ClientRow) {
    setError(null);
    try {
      const res = await fetch(`/api/admin/business/${client.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !client.isActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to update client');
        return;
      }
      setClients((prev) => prev.map((c) => (c.id === client.id ? { ...c, isActive: data.isActive } : c)));
    } catch {
      setError('Network error');
    }
  }

  function startEdit(client: ClientRow) {
    setEditingId(client.id);
    setEditContactName(client.contactName);
    setEditEmail(client.email);
    setEditCompanyName(client.companyName);
    setEditPhone(client.phone ?? '');
    setEditProjectId(client.projectId);
    setError(null);
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function saveEdit(client: ClientRow) {
    if (!editContactName.trim() || !editEmail.trim() || !editCompanyName.trim()) {
      setError('Contact name, email, and company name are required');
      return;
    }
    setEditSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/business/${client.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactName: editContactName.trim(),
          email: editEmail.trim(),
          companyName: editCompanyName.trim(),
          phone: editPhone.trim(),
          projectId: editProjectId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to update client');
        return;
      }
      setClients((prev) => prev.map((c) => (c.id === client.id ? data.client : c)));
      setEditingId(null);
    } catch {
      setError('Network error');
    } finally {
      setEditSaving(false);
    }
  }

  async function resendCredentials(client: ClientRow) {
    if (!window.confirm(`Reset ${client.contactName}'s password and generate new login credentials?`)) return;
    setResendingId(client.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/business/${client.id}/resend-credentials`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to resend credentials');
        return;
      }
      setNewCredentials({ name: data.contactName, email: data.email, password: data.temporaryPassword });
    } catch {
      setError('Network error');
    } finally {
      setResendingId(null);
    }
  }

  async function deleteClient(client: ClientRow) {
    if (!window.confirm(`Remove ${client.contactName} (${client.companyName}) from the directory?`)) return;
    setError(null);
    try {
      const res = await fetch(`/api/admin/business/${client.id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Failed to remove client');
        return;
      }
      setClients((prev) => prev.filter((c) => c.id !== client.id));
    } catch {
      setError('Network error');
    }
  }

  return (
    <BusinessTeamShell currentUser={currentUser}>
      <h1 style={{ color: COLORS.ink, margin: 0, fontSize: 36 }}>Business Directory</h1>
      <p style={{ color: '#4a4768', fontSize: 13, margin: '4px 0 0' }}>
        {clients.length} business contact{clients.length === 1 ? '' : 's'} · {clients.filter((c) => c.isActive).length} with Business Portal access, where they can raise concerns on their project.
      </p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 16 }}>
        {([['ALL', 'All', clients.length], ['ACTIVE', 'Portal active', clients.filter((c) => c.isActive).length], ['OFF', 'Access off', clients.filter((c) => !c.isActive).length]] as const).map(([k, label, n]) => (
          <button key={k} type="button" onClick={() => setStatusFilter(k)} style={pillStyle(statusFilter === k)}>
            {label} <span style={{ opacity: 0.7 }}>{n}</span>
          </button>
        ))}
      </div>

      <form method="get" style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <input type="search" name="q" defaultValue={query} placeholder="Search company, contact, email or project" style={{ flex: 1, maxWidth: 380, padding: '9px 14px', borderRadius: 10, border: `1px solid ${COLORS.border}`, font: 'inherit', fontSize: 13 }} />
        <button type="submit" style={{ padding: '9px 18px', borderRadius: 10, border: 'none', background: COLORS.primary, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
          Search
        </button>
      </form>

      {query && (
        <p style={{ color: '#888', fontSize: 13 }}>
          Showing clients matching &ldquo;{query}&rdquo; —{' '}
          <Link href="/business/team/directory" title="Clear the search">
            clear
          </Link>
        </p>
      )}

      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>{error}</p>
      )}

      {newCredentials && (
        <div style={credentialsBannerStyle}>
          <strong>{newCredentials.name}</strong>&rsquo;s Business Portal account is ready — share these now, the password
          won&rsquo;t be shown again:
          <div style={{ marginTop: 6, fontFamily: 'monospace', fontSize: 13 }}>
            Portal: /business/login
            <br />
            Email: {newCredentials.email}
            <br />
            Password: {newCredentials.password}
          </div>
          <button style={dismissButtonStyle} onClick={() => setNewCredentials(null)} title="Dismiss this message">
            Dismiss
          </button>
        </div>
      )}

      {projects.length === 0 ? (
        <p style={{ color: '#888', fontSize: 13, marginTop: 16 }}>Create a project first before adding a business contact.</p>
      ) : (
        <form onSubmit={createClient} style={createFormStyle}>
          <input style={inputStyle} placeholder="Contact name" value={name} onChange={(e) => setName(e.target.value)} required />
          <input
            style={inputStyle}
            type="email"
            placeholder="Email (used as login)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            style={inputStyle}
            placeholder="Company name"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            required
          />
          <input style={inputStyle} placeholder="Phone (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <select style={inputStyle} value={projectId} onChange={(e) => setProjectId(e.target.value)} title="Choose the project this contact belongs to">
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button type="submit" disabled={creating} style={addButtonStyle} title="Add this contact to the business directory">
            {creating ? 'Creating…' : '+ Add to directory'}
          </button>
        </form>
      )}

      <div style={tableWrapStyle}>
      <table style={tableStyle}>
        <thead>
          <tr>
            <th style={thStyle}>Company</th>
            <th style={thStyle}>Contact</th>
            <th style={thStyle}>Project</th>
            <th style={thStyle}>Status</th>
            <th style={thStyle}></th>
          </tr>
        </thead>
        <tbody>
          {clients.filter((c) => statusFilter === 'ALL' || (statusFilter === 'ACTIVE') === c.isActive).map((c) =>
            editingId === c.id ? (
              <tr key={c.id}>
                <td style={tdStyle}>
                  <input style={inputStyle} value={editCompanyName} onChange={(e) => setEditCompanyName(e.target.value)} placeholder="Company name" />
                  <input
                    style={{ ...inputStyle, marginTop: 4 }}
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="Phone (optional)"
                  />
                </td>
                <td style={tdStyle}>
                  <input style={inputStyle} value={editContactName} onChange={(e) => setEditContactName(e.target.value)} placeholder="Contact name" />
                  <input
                    style={{ ...inputStyle, marginTop: 4 }}
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="Email"
                  />
                </td>
                <td style={tdStyle}>
                  <select
                    style={inputStyle}
                    value={editProjectId}
                    onChange={(e) => setEditProjectId(e.target.value)}
                    title="Move this contact to a different project"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td style={tdStyle} colSpan={2}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button style={addButtonStyle} onClick={() => saveEdit(c)} disabled={editSaving} title="Save changes to this contact">
                      {editSaving ? 'Saving…' : 'Save'}
                    </button>
                    <button style={linkButtonStyle} onClick={cancelEdit} disabled={editSaving} title="Discard changes">
                      Cancel
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              <tr key={c.id}>
                <td style={tdStyle}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                    <Avatar name={c.companyName} src={c.logoUrl} size={36} square />
                    <span>
                      <Link href={`/business/team/directory/${c.id}`} style={{ fontWeight: 700, color: 'inherit', textDecoration: 'none' }} title={`Open ${c.companyName}'s profile`}>
                        {c.companyName}
                      </Link>
                      {c.phone && <div style={{ fontSize: 11, color: '#6c68a0' }}>{c.phone}</div>}
                    </span>
                  </span>
                </td>
                <td style={tdStyle}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                    <Avatar name={c.contactName} src={c.contactAvatarUrl} size={30} />
                    <span>
                      {c.contactName}
                      <div style={{ fontSize: 11, color: '#999' }}>{c.email}</div>
                    </span>
                  </span>
                </td>
                <td style={tdStyle}>{c.projectName}</td>
                <td style={tdStyle}>
                  <button
                    role="switch"
                    aria-checked={c.isActive}
                    onClick={() => toggleActive(c)}
                    title={c.isActive ? 'Deactivate this account' : 'Activate this account'}
                    style={{ ...switchTrackStyle, background: c.isActive ? COLORS.primary : '#ccc' }}
                  >
                    <span style={{ ...switchThumbStyle, left: c.isActive ? 20 : 2 }} />
                  </button>
                </td>
                <td style={tdStyle}>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button
                      style={linkButtonStyle}
                      onClick={() => startEdit(c)}
                      title={`Edit ${c.contactName}'s contact details`}
                    >
                      Edit
                    </button>
                    <button
                      style={linkButtonStyle}
                      onClick={() => resendCredentials(c)}
                      disabled={resendingId === c.id}
                      title={`Reset ${c.contactName}'s password and show new login credentials`}
                    >
                      {resendingId === c.id ? 'Sending…' : 'Resend credentials'}
                    </button>
                    <button
                      style={{ ...linkButtonStyle, color: COLORS.danger }}
                      onClick={() => deleteClient(c)}
                      title={`Remove ${c.contactName} from the directory — cannot be undone`}
                    >
                      Remove
                    </button>
                  </div>
                </td>
              </tr>
            )
          )}
          {clients.length === 0 && (
            <tr>
              <td style={tdStyle} colSpan={5}>
                {query ? `No clients match "${query}".` : 'No business contacts yet.'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
    </BusinessTeamShell>
  );
}

const createFormStyle: CSSProperties = { display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' };
const inputStyle: CSSProperties = { padding: '10px 14px', borderRadius: 12, border: `1px solid ${COLORS.border}`, fontSize: 13, background: '#fff' };
const tableWrapStyle: CSSProperties = { marginTop: 16, background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 20, overflow: 'auto' };
function pillStyle(on: boolean): CSSProperties {
  return { padding: '8px 16px', borderRadius: 999, border: `1px solid ${on ? COLORS.primary : COLORS.border}`, background: on ? COLORS.primary : '#fff', color: on ? '#fff' : COLORS.ink, fontSize: 12, fontWeight: 700, cursor: 'pointer', font: 'inherit' };
}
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

const thStyle: CSSProperties = {
  textAlign: 'left',
  fontSize: 10,
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
  color: '#6c68a0',
  padding: '10px 12px',
  borderBottom: `1px solid ${COLORS.border}`,
};

const tdStyle: CSSProperties = { padding: '10px 12px', borderBottom: `1px solid ${COLORS.border}`, fontSize: 13 };

const switchTrackStyle: CSSProperties = { position: 'relative', width: 40, height: 22, borderRadius: 11, border: 'none', padding: 0, cursor: 'pointer' };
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

const linkButtonStyle: CSSProperties = { border: `1px solid ${COLORS.border}`, background: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 700, padding: '6px 12px', borderRadius: 999 };
