import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { requireUser } from '@/lib/auth';
import { AURA_COLORS, BRAND_TAGLINE, COLORS } from '@/lib/theme';
import Logo from '@/components/Logo';

export const getServerSideProps: GetServerSideProps = async (context) => {
  const session = await requireUser(context);
  if ('user' in session) {
    return { redirect: { destination: '/projects', permanent: false } };
  }
  return { props: {} };
};

export default function Signup() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, username, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Sign up failed');
        return;
      }
      router.push('/projects');
    } catch {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ padding: '2rem', maxWidth: 360, margin: '10vh auto 0' }}>
      <h1 style={{ margin: '0 0 8px' }}>
        <Logo size={44} />
      </h1>
      <p style={{ margin: '0 0 16px', fontFamily: "'Unbounded', system-ui, sans-serif", fontWeight: 400, fontSize: 13, color: AURA_COLORS.mint }}>{BRAND_TAGLINE}</p>
      <p style={{ color: '#666' }}>Create an account.</p>
      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>
          {error}
        </p>
      )}
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          style={inputStyle}
          placeholder="Full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
        <input
          style={inputStyle}
          placeholder="Username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <input
          style={inputStyle}
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button type="submit" style={buttonStyle} disabled={loading} title="Create your account">
          {loading ? 'Creating account…' : 'Sign up'}
        </button>
      </form>
      <p style={{ fontSize: 13, color: '#666', marginTop: 16 }}>
        Already have an account? <Link href="/login" style={{ color: COLORS.primaryDark }} title="Go to sign in">Sign in</Link>
      </p>
    </main>
  );
}

const inputStyle: CSSProperties = {
  padding: '10px 12px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  font: 'inherit',
};

const buttonStyle: CSSProperties = {
  padding: '10px 16px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
};
