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
  const [done, setDone] = useState(false);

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
      setDone(true);
    } catch {
      setError('Network error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={pageStyle}>
      <div style={{ ...ringStyle, top: -150, right: -150, borderColor: '#d9d5ff', borderLeftColor: 'transparent', borderBottomColor: 'transparent' }} aria-hidden="true" />
      <div style={{ ...ringStyle, bottom: -120, left: -120, width: 300, height: 300, borderWidth: 44, borderColor: '#bff0d9', borderRightColor: 'transparent', borderBottomColor: 'transparent' }} aria-hidden="true" />
      <div style={cardStyle}>
        <Logo size={40} />
        <span style={taglineStyle}>{BRAND_TAGLINE}</span>
        <h1 style={{ margin: '26px 0 8px', fontSize: 26, color: COLORS.ink }}>Create account</h1>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: '#4a4768' }}>
          {done ? 'Account created. An admin needs to activate it before you can sign in.' : 'Passwords need 8+ characters with a number and a symbol.'}
        </p>
        {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{error}</p>}
        <form onSubmit={submit} hidden={done} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="signup-name" style={labelStyle}>Full name</label>
          <input id="signup-name" name="name" autoComplete="name" style={inputStyle} placeholder="Your full name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <label htmlFor="signup-username" style={{ ...labelStyle, marginTop: 10 }}>Username</label>
          <input id="signup-username" name="username" autoComplete="username" style={inputStyle} placeholder="Choose a username" value={username} onChange={(e) => setUsername(e.target.value)} />
          <label htmlFor="signup-password" style={{ ...labelStyle, marginTop: 10 }}>Password</label>
          <input id="signup-password" name="password" autoComplete="new-password" style={inputStyle} type="password" placeholder="Choose a password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="submit" style={buttonStyle} disabled={loading} title="Create your account">
            {loading ? 'Creating account…' : 'Sign up →'}
          </button>
        </form>
        <p style={{ fontSize: 13, color: '#4a4768', marginTop: 18 }}>
          Already have an account? <Link href="/login" style={linkStyle}>Sign in</Link>
        </p>
      </div>
    </main>
  );
}

const pageStyle: CSSProperties = { minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, background: COLORS.cream, position: 'relative', overflow: 'hidden' };
const ringStyle: CSSProperties = { position: 'absolute', width: 380, height: 380, borderRadius: '50%', border: '56px solid', pointerEvents: 'none' };
const cardStyle: CSSProperties = { position: 'relative', width: '100%', maxWidth: 424, background: '#fff', borderRadius: 28, padding: 40, border: `1px solid ${COLORS.border}`, boxShadow: '0 30px 60px rgba(21,19,43,0.08)' };
const taglineStyle: CSSProperties = { display: 'inline-block', marginTop: 10, background: AURA_COLORS.mint, color: COLORS.ink, borderRadius: 999, padding: '4px 12px', fontFamily: "'Unbounded', system-ui, sans-serif", fontSize: 11, fontWeight: 700 };
const labelStyle: CSSProperties = { fontSize: 13, fontWeight: 700, color: COLORS.ink };
const linkStyle: CSSProperties = { color: COLORS.primary, fontWeight: 700 };
const inputStyle: CSSProperties = { padding: '14px 16px', borderRadius: 14, border: `1px solid ${COLORS.border}`, font: 'inherit' };
const buttonStyle: CSSProperties = { marginTop: 14, padding: '15px 16px', borderRadius: 999, border: 'none', background: COLORS.primary, color: '#fff', fontWeight: 700, fontSize: 15, boxShadow: '0 10px 24px rgba(91,75,255,0.35)', cursor: 'pointer' };
