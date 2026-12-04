import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import { requireBusinessTeam } from '@/lib/auth';
import { CLIENT_COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';

type Props = {
  currentUser: { name: string; role: string };
  email: string;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  return { props: { currentUser: { name: session.user.name, role: session.user.role }, email: session.user.email } };
};

export default function TeamAccount({ currentUser, email }: Props) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/business/team/password', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current, next }) });
      const json = await res.json();
      if (!res.ok) {
        setMessage({ ok: false, text: json.error || 'Failed to change the password' });
        return;
      }
      setMessage({ ok: true, text: 'Password changed.' });
      setCurrent('');
      setNext('');
    } catch {
      setMessage({ ok: false, text: 'Network error' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <BusinessTeamShell currentUser={currentUser}>
      <h1 style={{ color: CLIENT_COLORS.ink, margin: 0 }}>Account</h1>
      <p style={{ margin: '4px 0 0', fontSize: 13, color: '#375a70' }}>
        {currentUser.name} · {email}
      </p>

      <section style={card}>
        <h2 style={{ fontSize: 15, color: CLIENT_COLORS.ink, margin: 0 }}>Change password</h2>
        {message && <p style={{ color: message.ok ? '#15803D' : '#B91C1C', fontSize: 13 }}>{message.text}</p>}
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 360, marginTop: 10 }}>
          <label style={label}>
            Current password
            <input type="password" style={input} value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" />
          </label>
          <label style={label}>
            New password
            <input type="password" style={input} value={next} onChange={(e) => setNext(e.target.value)} required autoComplete="new-password" />
          </label>
          <p style={{ margin: 0, fontSize: 12, color: '#375a70' }}>At least 8 characters, with a number and a symbol.</p>
          <div>
            <button type="submit" style={button} disabled={saving}>
              {saving ? 'Saving…' : 'Change password'}
            </button>
          </div>
        </form>
      </section>
    </BusinessTeamShell>
  );
}

const card: CSSProperties = { marginTop: 16, padding: 22, background: '#fff', border: `1px solid ${CLIENT_COLORS.border}`, borderRadius: 20 };
const label: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#375a70' };
const input: CSSProperties = { padding: '10px 12px', borderRadius: 10, border: `1px solid ${CLIENT_COLORS.border}`, font: 'inherit' };
const button: CSSProperties = { padding: '10px 18px', borderRadius: 999, border: 'none', background: CLIENT_COLORS.primary, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' };
