import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';

type Props = {
  currentUser: { name: string; role: string };
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  return { props: { currentUser: { name: session.user.name, role: session.user.role } } };
};

export default function NewProject({ currentUser }: Props) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, clientName, description: description || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to create project');
        return;
      }
      router.push(`/projects/${data.slug}`);
    } catch {
      setError('Network error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell currentUser={currentUser}>
      <div style={{ maxWidth: 480 }}>
        <Link href="/projects" style={{ color: COLORS.primaryDark, fontSize: 13 }} title="Back to all projects">
          ← All projects
        </Link>
        <h1 style={{ color: COLORS.ink, marginTop: 4 }}>New Project</h1>

        {error && (
          <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>
            {error}
          </p>
        )}

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={labelStyle}>
            Project name
            <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </label>
          <label style={labelStyle}>
            Client name
            <input style={inputStyle} value={clientName} onChange={(e) => setClientName(e.target.value)} required />
          </label>
          <label style={labelStyle}>
            Description (optional)
            <textarea
              style={{ ...inputStyle, minHeight: 80 }}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <div>
            <button type="submit" style={buttonStyle} disabled={submitting} title="Create this project">
              {submitting ? 'Creating…' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}

const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#444' };
const inputStyle: CSSProperties = { padding: '8px 10px', borderRadius: 6, border: `1px solid ${COLORS.border}`, font: 'inherit' };
const buttonStyle: CSSProperties = {
  padding: '10px 16px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
};
