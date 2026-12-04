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

export default function Login() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Login failed');
        return;
      }
      router.push('/projects');
    } catch {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  }

  function useDemo() {
    setUsername('admin');
    setPassword('admin');
  }

  return (
    <main style={pageStyle}>
      <div style={{ ...ringStyle, top: -150, right: -150, borderColor: '#d9d5ff', borderLeftColor: 'transparent', borderBottomColor: 'transparent' }} aria-hidden="true" />
      <div style={{ ...ringStyle, bottom: -120, left: -120, width: 300, height: 300, borderWidth: 44, borderColor: '#bff0d9', borderRightColor: 'transparent', borderBottomColor: 'transparent' }} aria-hidden="true" />
      <div style={cardStyle}>
        <Logo size={40} />
        <span style={taglineStyle}>{BRAND_TAGLINE}</span>
        <h1 style={{ margin: '26px 0 16px', fontSize: 26, color: COLORS.ink }}>Sign in</h1>
        {process.env.NODE_ENV !== 'production' && (
        <div style={demoStyle}>
          <span style={{ color: AURA_COLORS.mint, fontSize: 18 }}>✦</span>
          <span style={{ flex: 1, fontSize: 13 }}>
            Demo account: <strong>admin</strong> / <strong>admin</strong>
          </span>
          <button type="button" onClick={useDemo} style={demoButtonStyle}>
            Use demo
          </button>
        </div>
        )}
        {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{error}</p>}
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="login-username" style={labelStyle}>Username</label>
          <input id="login-username" name="username" autoComplete="username" style={inputStyle} placeholder="Your username" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
          <label htmlFor="login-password" style={{ ...labelStyle, marginTop: 10 }}>Password</label>
          <div style={{ position: 'relative' }}>
            <input id="login-password" name="password" autoComplete="current-password" style={{ ...inputStyle, width: '100%', paddingRight: 64 }} type={showPassword ? 'text' : 'password'} placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" onClick={() => setShowPassword((v) => !v)} style={showStyle} aria-label={showPassword ? 'Hide password' : 'Show password'}>
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          <button type="submit" style={buttonStyle} disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in →'}
          </button>
        </form>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#4a4768', marginTop: 18 }}>
          <span>
            No account? <Link href="/signup" style={linkStyle}>Sign up</Link>
          </span>
          <Link href="/business/login" style={linkStyle}>Business Portal ↗</Link>
        </div>
      </div>
      <p style={{ position: 'relative', fontSize: 12, color: '#6c68a0', marginTop: 20 }}>© {new Date().getFullYear()} AURA</p>
    </main>
  );
}

const pageStyle: CSSProperties = { minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, background: COLORS.cream, position: 'relative', overflow: 'hidden' };
const ringStyle: CSSProperties = { position: 'absolute', width: 380, height: 380, borderRadius: '50%', border: '56px solid', pointerEvents: 'none' };
const cardStyle: CSSProperties = { position: 'relative', width: '100%', maxWidth: 424, background: '#fff', borderRadius: 28, padding: 40, border: `1px solid ${COLORS.border}`, boxShadow: '0 30px 60px rgba(21,19,43,0.08)' };
const taglineStyle: CSSProperties = { display: 'inline-block', marginTop: 10, background: AURA_COLORS.mint, color: COLORS.ink, borderRadius: 999, padding: '4px 12px', fontFamily: "'Unbounded', system-ui, sans-serif", fontSize: 11, fontWeight: 700 };
const demoStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, background: COLORS.mintTint, border: '1px solid #b5ecd2', borderRadius: 12, padding: '10px 12px', marginBottom: 18, color: '#0c4a34' };
const demoButtonStyle: CSSProperties = { background: AURA_COLORS.mint, color: COLORS.ink, border: 'none', borderRadius: 999, padding: '8px 14px', fontSize: 12, fontWeight: 700, cursor: 'pointer' };
const labelStyle: CSSProperties = { fontSize: 13, fontWeight: 700, color: COLORS.ink };
const showStyle: CSSProperties = { position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: COLORS.primary, fontWeight: 600, fontSize: 12, cursor: 'pointer' };
const linkStyle: CSSProperties = { color: COLORS.primary, fontWeight: 700 };

const inputStyle: CSSProperties = {
  padding: '14px 16px',
  borderRadius: 14,
  border: `1px solid ${COLORS.border}`,
  font: 'inherit',
};

const buttonStyle: CSSProperties = {
  marginTop: 14,
  padding: '15px 16px',
  borderRadius: 999,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  fontWeight: 700,
  fontSize: 15,
  boxShadow: '0 10px 24px rgba(91,75,255,0.35)',
  cursor: 'pointer',
};
