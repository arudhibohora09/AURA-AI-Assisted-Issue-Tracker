import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import { useRouter } from 'next/router';
import { requireClient } from '@/lib/auth';
import { CLIENT_COLORS } from '@/lib/theme';
import Logo from '@/components/Logo';

export const getServerSideProps: GetServerSideProps = async (context) => {
  const session = await requireClient(context);
  if ('user' in session) {
    return { redirect: { destination: '/business', permanent: false } };
  }
  // Already signed in as business development: go straight to their workspace.
  if (session.redirect.destination === '/business/team') {
    return { redirect: { destination: '/business/team', permanent: false } };
  }
  return { props: {} };
};

export default function BusinessLogin() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/business-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Sign in failed');
        return;
      }
      router.push('/business');
    } catch {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ minHeight: '100vh', background: CLIENT_COLORS.bg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={cardStyle}>
        <Logo size={40} />
        <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 1, color: CLIENT_COLORS.primary, textTransform: 'uppercase', marginTop: 14 }}>
          Business Directory
        </div>
        <h1 style={{ color: CLIENT_COLORS.ink, margin: '4px 0 4px' }}>Business Portal</h1>
        <p style={{ color: CLIENT_COLORS.muted, marginTop: 0, fontSize: 14 }}>
          Sign in to raise a concern about your project or check on one you&rsquo;ve already sent us.
        </p>

        {error && (
          <p style={{ color: '#B91C1C', background: '#FEE2E2', padding: '8px 12px', borderRadius: 6, fontSize: 13 }}>
            {error}
          </p>
        )}

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
          <label htmlFor="biz-username" style={fieldLabelStyle}>Email or username</label>
          <input
            id="biz-username"
            name="username"
            autoComplete="username"
            style={inputStyle}
            type="text"
            placeholder="Email or username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoFocus
          />
          <label htmlFor="biz-password" style={fieldLabelStyle}>Password</label>
          <input
            id="biz-password"
            name="password"
            autoComplete="current-password"
            style={inputStyle}
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="submit" style={buttonStyle} disabled={loading} title="Sign in to the Business Portal">
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p style={{ fontSize: 12, color: '#7a97ab', marginTop: 20 }}>
          Don&rsquo;t have access yet? Ask your project contact to set up your Business Directory account.
        </p>
        <p style={{ fontSize: 12, color: '#7a97ab', marginTop: 4 }}>
          Team member? <a href="/login" style={{ color: CLIENT_COLORS.primary }} title="Go to the staff sign-in page">Staff sign in →</a>
        </p>
      </div>
    </main>
  );
}

const cardStyle: CSSProperties = {
  width: 380,
  padding: '32px 28px',
  background: '#fff',
  borderRadius: 14,
  border: `1px solid ${CLIENT_COLORS.border}`,
  boxShadow: '0 12px 32px rgba(3, 105, 161, 0.12)',
};

const fieldLabelStyle: CSSProperties = { fontSize: 13, fontWeight: 700, color: CLIENT_COLORS.ink, marginBottom: -6 };

const inputStyle: CSSProperties = {
  padding: '10px 12px',
  borderRadius: 8,
  border: `1px solid ${CLIENT_COLORS.border}`,
  font: 'inherit',
};

const buttonStyle: CSSProperties = {
  padding: '10px 16px',
  borderRadius: 8,
  border: 'none',
  background: CLIENT_COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
  fontWeight: 600,
};
