import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import { prisma } from '@/lib/prisma';
import { requireClient } from '@/lib/auth';
import { AURA_COLORS, CLIENT_COLORS } from '@/lib/theme';
import BusinessShell from '@/components/BusinessShell';
import Avatar from '@/components/Avatar';
import PhotoUpload from '@/components/PhotoUpload';

type Props = {
  profile: { name: string; email: string; phone: string; companyName: string; projectName: string };
  contactAvatarUrl: string | null;
  logoUrl: string | null;
  companyId: string;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireClient(context);
  if ('redirect' in session) return session;

  const company = await prisma.clientProfile.findUnique({ where: { userId: session.user.id }, include: { project: true } });
  // The admin previewing the portal has no business profile of their own.
  if (!company) return { redirect: { destination: '/business', permanent: false } };

  return {
    props: {
      profile: {
        name: session.user.name,
        email: session.user.email,
        phone: company.phone ?? '',
        companyName: company.companyName,
        projectName: company.project.name,
      },
      contactAvatarUrl: session.user.avatarUrl,
      logoUrl: company.logoUrl,
      companyId: company.id,
    },
  };
};

type Message = { ok: boolean; text: string } | null;

export default function BusinessProfile({ profile: initial, contactAvatarUrl: initialAvatar, logoUrl: initialLogo, companyId }: Props) {
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(initial);
  const [avatarUrl, setAvatarUrl] = useState(initialAvatar);
  const [logoUrl, setLogoUrl] = useState(initialLogo);
  const [saving, setSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<Message>(null);

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMessage, setPwMessage] = useState<Message>(null);

  const dirty = form.name !== saved.name || form.email !== saved.email || form.phone !== saved.phone || form.companyName !== saved.companyName;
  const set = (key: 'name' | 'email' | 'phone' | 'companyName', value: string) => setForm((f) => ({ ...f, [key]: value }));

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setProfileMessage(null);
    try {
      const res = await fetch('/api/business/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: { name: form.name, email: form.email, phone: form.phone, companyName: form.companyName } }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProfileMessage({ ok: false, text: data.error || 'Failed to save your profile' });
        return;
      }
      const next = { ...saved, ...data.profile };
      setSaved(next);
      setForm(next);
      setProfileMessage({ ok: true, text: 'Your profile is saved.' });
    } catch {
      setProfileMessage({ ok: false, text: 'Network error' });
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    if (pw.next !== pw.confirm) {
      setPwMessage({ ok: false, text: 'The new passwords do not match' });
      return;
    }
    setPwBusy(true);
    setPwMessage(null);
    try {
      const res = await fetch('/api/business/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: { current: pw.current, next: pw.next } }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPwMessage({ ok: false, text: data.error || 'Failed to change your password' });
        return;
      }
      setPw({ current: '', next: '', confirm: '' });
      setPwMessage({ ok: true, text: 'Password changed.' });
    } catch {
      setPwMessage({ ok: false, text: 'Network error' });
    } finally {
      setPwBusy(false);
    }
  }

  return (
    <BusinessShell companyName={saved.companyName} contactName={saved.name} companyLogoUrl={logoUrl}>
      <h1 style={{ margin: 0, fontSize: 32, color: CLIENT_COLORS.ink }}>Your profile</h1>
      <p style={{ margin: '4px 0 16px', fontSize: 13, color: CLIENT_COLORS.muted }}>
        Keep your contact details up to date. Project: <b>{saved.projectName}</b>
      </p>

      <section style={cardStyle}>
        <h2 style={h2Style}>Photos</h2>
        <div style={{ display: 'flex', gap: 40, flexWrap: 'wrap', marginTop: 12 }}>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            <Avatar name={saved.name} src={avatarUrl} size={88} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: CLIENT_COLORS.ink, marginBottom: 8 }}>Your profile photo</div>
              <PhotoUpload target="user" hasPhoto={Boolean(avatarUrl)} label="photo" onChange={setAvatarUrl} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            <Avatar name={saved.companyName} src={logoUrl} size={88} square />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: CLIENT_COLORS.ink, marginBottom: 8 }}>Company logo</div>
              <PhotoUpload target="company" id={companyId} hasPhoto={Boolean(logoUrl)} label="logo" onChange={setLogoUrl} />
            </div>
          </div>
        </div>
      </section>

      <section style={cardStyle}>
        <h2 style={h2Style}>Contact details</h2>
        <form onSubmit={saveProfile} style={formStyle}>
          <div style={rowStyle}>
            <label style={labelStyle}>
              Your name
              <input style={inputStyle} value={form.name} onChange={(e) => set('name', e.target.value)} required />
            </label>
            <label style={labelStyle}>
              Email (also your login)
              <input style={inputStyle} type="email" value={form.email} onChange={(e) => set('email', e.target.value)} required />
            </label>
          </div>
          <div style={rowStyle}>
            <label style={labelStyle}>
              Company name
              <input style={inputStyle} value={form.companyName} onChange={(e) => set('companyName', e.target.value)} required />
            </label>
            <label style={labelStyle}>
              Phone
              <input style={inputStyle} type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="Optional" />
            </label>
          </div>
          {profileMessage && <p style={messageStyle(profileMessage.ok)}>{profileMessage.text}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" style={buttonStyle} disabled={saving || !dirty}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            {dirty && (
              <button type="button" style={secondaryButtonStyle} onClick={() => setForm(saved)} disabled={saving}>
                Discard
              </button>
            )}
          </div>
        </form>
      </section>

      <section style={cardStyle}>
        <h2 style={h2Style}>Change password</h2>
        <form onSubmit={changePassword} style={formStyle}>
          <label style={labelStyle}>
            Current password
            <input style={inputStyle} type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
          </label>
          <div style={rowStyle}>
            <label style={labelStyle}>
              New password
              <input style={inputStyle} type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required />
            </label>
            <label style={labelStyle}>
              Confirm new password
              <input style={inputStyle} type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required />
            </label>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: CLIENT_COLORS.muted }}>At least 8 characters, with a number and a symbol.</p>
          {pwMessage && <p style={messageStyle(pwMessage.ok)}>{pwMessage.text}</p>}
          <div>
            <button type="submit" style={buttonStyle} disabled={pwBusy || !pw.current || !pw.next}>
              {pwBusy ? 'Changing…' : 'Change password'}
            </button>
          </div>
        </form>
      </section>
    </BusinessShell>
  );
}

const cardStyle: CSSProperties = { background: '#fff', border: `1px solid ${CLIENT_COLORS.border}`, borderRadius: 20, padding: 22, marginTop: 16 };
const h2Style: CSSProperties = { fontSize: 15, color: CLIENT_COLORS.ink, margin: 0 };
const formStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 };
const rowStyle: CSSProperties = { display: 'flex', gap: 12, flexWrap: 'wrap' };
const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#375a70', flex: '1 1 240px' };
const inputStyle: CSSProperties = { padding: '10px 14px', borderRadius: 12, border: `1px solid ${CLIENT_COLORS.border}`, font: 'inherit' };
const buttonStyle: CSSProperties = {
  padding: '10px 22px',
  borderRadius: 999,
  border: 'none',
  background: CLIENT_COLORS.primary,
  color: '#fff',
  fontWeight: 700,
  fontSize: 13,
  cursor: 'pointer',
};
const secondaryButtonStyle: CSSProperties = {
  padding: '10px 22px',
  borderRadius: 999,
  border: `1.5px solid ${AURA_COLORS.ink}`,
  background: '#fff',
  color: AURA_COLORS.ink,
  fontWeight: 700,
  fontSize: 13,
  cursor: 'pointer',
};
function messageStyle(ok: boolean): CSSProperties {
  return ok
    ? { margin: 0, fontSize: 13, color: AURA_COLORS.ink, background: '#E3F9EF', border: `1px solid ${AURA_COLORS.mint}`, padding: '8px 12px', borderRadius: 8 }
    : { margin: 0, fontSize: 13, color: '#B91C1C', background: '#FEE2E2', padding: '8px 12px', borderRadius: 8 };
}
