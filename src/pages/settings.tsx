import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useMemo, useState } from 'react';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import { MILESTONE_LABELS, REMINDER_LEAD_OPTIONS } from '@/lib/sprintMilestones';
import { getWorkspaceSettings, type WorkspaceSettingsData } from '@/lib/workspaceSettings';
import { BS_MONTHS, adToBs } from '@/lib/calendar';
import { profileFor, WEEKDAYS, type ProfileData } from '@/lib/profileData';
import AppShell from '@/components/AppShell';
import Avatar from '@/components/Avatar';
import PhotoUpload from '@/components/PhotoUpload';

type Props = {
  currentUser: { name: string; role: string };
  isAdmin: boolean;
  workspace: WorkspaceSettingsData;
  profile: ProfileData;
  avatarUrl: string | null;
  today: string;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;
  const u = session.user;
  return {
    props: {
      currentUser: { name: u.name, role: u.role },
      isAdmin: u.role === 'ADMIN',
      workspace: await getWorkspaceSettings(),
      profile: profileFor(u),
      avatarUrl: u.avatarUrl,
      today: new Date().toISOString().slice(0, 10),
    },
  };
};

type Tab = 'reminders' | 'calendar' | 'profile' | 'password';
const TABS: { key: Tab; label: string }[] = [
  { key: 'reminders', label: 'Reminders' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'profile', label: 'Profile' },
  { key: 'password', label: 'Password' },
];

const MILESTONE_ROWS = [
  { key: 'remindDevSubmission', title: 'Developer submission', sub: 'Developers on the sprint' },
  { key: 'remindQaHandover', title: 'QA handover', sub: 'QA on the sprint' },
  { key: 'remindSprintEnd', title: 'Sprint deadline', sub: 'Everyone on the sprint' },
  { key: 'remindTicketDue', title: 'Ticket due dates', sub: 'Whoever the ticket is assigned to' },
] as const;

function strength(pw: string): number {
  let s = 0;
  if (pw.length >= 8) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  if (pw.length >= 12) s++;
  return s;
}

async function patch(body: unknown): Promise<{ ok: boolean; data: any }> {
  try {
    const res = await fetch('/api/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  } catch {
    return { ok: false, data: { error: 'Network error' } };
  }
}

export default function Settings({ currentUser, isAdmin, workspace: initialWs, profile: initialProfile, avatarUrl: initialAvatar, today }: Props) {
  const [avatarUrl, setAvatarUrl] = useState(initialAvatar);
  const [tab, setTab] = useState<Tab>('reminders');
  const [saved, setSaved] = useState(initialWs);
  const [ws, setWs] = useState(initialWs);
  const [savedProfile, setSavedProfile] = useState(initialProfile);
  const [profile, setProfile] = useState(initialProfile);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const workspaceTab = tab === 'reminders' || tab === 'calendar';
  const readOnly = workspaceTab && !isAdmin;
  const dirty = workspaceTab
    ? isAdmin && JSON.stringify(ws) !== JSON.stringify(saved)
    : tab === 'profile'
      ? JSON.stringify(profile) !== JSON.stringify(savedProfile)
      : Boolean(pw.current || pw.next || pw.confirm);

  const todayDate = new Date(today + 'T00:00:00');
  const todayBs = adToBs(todayDate);
  const todayAd = todayDate.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const weekday = todayDate.toLocaleDateString('en-GB', { weekday: 'short' });
  const todayBsText = todayBs ? `${weekday}, ${todayBs.d} ${BS_MONTHS[todayBs.m - 1]} ${todayBs.y}` : '';

  const preview = useMemo(() => {
    const dev = new Date(todayDate);
    dev.setDate(dev.getDate() + 9); // an illustrative deadline, 9 days out
    const remind5 = new Date(dev);
    remind5.setDate(remind5.getDate() - 5);
    const remind3 = new Date(dev);
    remind3.setDate(remind3.getDate() - 3);
    const fmtDay = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const how = ws.notifyInApp && ws.notifyEmail ? 'in aura and by email' : ws.notifyEmail ? 'by email' : ws.notifyInApp ? 'in aura' : 'nowhere (every channel is off)';
    return `Developers on a sprint get a reminder ${how} on ${fmtDay(remind5)} and again on ${fmtDay(remind3)}, 5 and 3 days before the ${MILESTONE_LABELS.DEV_SUBMISSION.toLowerCase()} on ${fmtDay(dev)}.`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws, today]);

  const strengthScore = strength(pw.next);

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      if (tab === 'password') {
        if (pw.next !== pw.confirm) return setMessage({ ok: false, text: 'New passwords do not match' });
        const r = await patch({ password: { current: pw.current, next: pw.next } });
        if (!r.ok) return setMessage({ ok: false, text: r.data.error || 'Failed to change password' });
        setPw({ current: '', next: '', confirm: '' });
        return setMessage({ ok: true, text: 'Password changed.' });
      }
      if (tab === 'profile') {
        const r = await patch({ profile });
        if (!r.ok) return setMessage({ ok: false, text: r.data.error || 'Failed to save profile' });
        setSavedProfile(r.data.profile);
        setProfile(r.data.profile);
        return setMessage({ ok: true, text: 'All changes saved.' });
      }
      const r = await patch({ workspace: ws });
      if (!r.ok) return setMessage({ ok: false, text: r.data.error || 'Failed to save settings' });
      setSaved(r.data.workspace);
      setWs(r.data.workspace);
      setMessage({ ok: true, text: 'All changes saved.' });
    } finally {
      setBusy(false);
    }
  }

  function discard() {
    setMessage(null);
    if (tab === 'profile') setProfile(savedProfile);
    else if (tab === 'password') setPw({ current: '', next: '', confirm: '' });
    else setWs(saved);
  }

  const set = <K extends keyof WorkspaceSettingsData>(k: K, v: WorkspaceSettingsData[K]) => setWs((w) => ({ ...w, [k]: v }));
  const roleLabel = currentUser.role.charAt(0) + currentUser.role.slice(1).toLowerCase().replace('_', ' ');

  return (
    <AppShell currentUser={currentUser}>
      <h1 style={{ color: COLORS.ink, margin: 0, fontSize: 36 }}>Settings</h1>
      <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>Reminders and calendar apply to the whole workspace. Profile and password are just yours.</p>

      <div style={{ display: 'flex', gap: 20, marginTop: 20, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <nav style={tabsStyle} aria-label="Settings sections">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              style={tabStyle(tab === t.key)}
              onClick={() => {
                setTab(t.key);
                setMessage(null);
              }}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div style={{ flex: '1 1 420px', maxWidth: 820, minWidth: 0, paddingBottom: 90 }}>
          {readOnly && <p style={noteStyle}>Only an admin can change workspace settings. You can see the current values below.</p>}

          {tab === 'reminders' && (
            <section style={{ ...cardStyle, borderColor: COLORS.primary }}>
              <h2 style={h2Style}>Deadline reminders</h2>
              <p style={helpStyle}>
                aura nudges the right people before each sprint deadline: <b>5 days</b> before, <b>3 days</b> before, and on the day itself. This is fixed for every sprint.
              </p>
              <div style={labelStyle}>Remind people about ticket due dates this many days before</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
                {REMINDER_LEAD_OPTIONS.map((d) => (
                  <button key={d} type="button" disabled={readOnly} onClick={() => set('reminderLeadDays', d)} style={dayStyle(ws.reminderLeadDays === d)}>
                    <b style={{ fontSize: 18 }}>{d}</b>
                    <span style={{ fontSize: 10 }}>{d === 1 ? 'day' : 'days'}</span>
                  </button>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                {MILESTONE_ROWS.map((m) => (
                  <label key={m.key} style={checkCardStyle(ws[m.key])}>
                    <input type="checkbox" disabled={readOnly} checked={ws[m.key]} onChange={(e) => set(m.key, e.target.checked)} style={{ accentColor: COLORS.primary, width: 16, height: 16 }} />
                    <span>
                      <b style={{ display: 'block', fontSize: 13 }}>{m.title}</b>
                      <span style={{ fontSize: 11, color: '#4a4768' }}>{m.sub}</span>
                    </span>
                  </label>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 28, marginTop: 18, flexWrap: 'wrap' }}>
                <Switch label="In-app notifications" on={ws.notifyInApp} disabled={readOnly} onChange={(v) => set('notifyInApp', v)} />
                <Switch label="Email" on={ws.notifyEmail} disabled={readOnly} onChange={(v) => set('notifyEmail', v)} />
              </div>
              {ws.notifyEmail && (
                <p style={{ ...helpStyle, marginTop: 10 }}>
                  Emails go to the address on each person’s profile, and are sent only when the server has SMTP configured (SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM).
                </p>
              )}
              <div style={previewStyle}>
                <b style={{ color: COLORS.mint }}>✦ Preview</b> · {preview}
              </div>
            </section>
          )}

          {tab === 'calendar' && (
            <section style={cardStyle}>
              <h2 style={h2Style}>Calendar</h2>
              <p style={helpStyle}>The default for everyone. Anyone can still flip AD / BS from the top bar.</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                {(
                  [
                    ['AD', 'Gregorian (AD)', todayAd],
                    ['BS', 'Bikram Sambat (BS)', todayBsText],
                  ] as const
                ).map(([k, title, sample]) => (
                  <label key={k} style={checkCardStyle(ws.calendarDefault === k)}>
                    <input type="radio" name="cal" disabled={readOnly} checked={ws.calendarDefault === k} onChange={() => set('calendarDefault', k)} style={{ accentColor: COLORS.primary, width: 16, height: 16 }} />
                    <span>
                      <b style={{ display: 'block', fontSize: 14 }}>{title}</b>
                      <span style={{ fontSize: 12, color: '#4a4768' }}>
                        Today shows as <b>{sample}</b>
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 16, fontSize: 13, fontWeight: 600 }}>
                Week starts on
                <div style={{ display: 'inline-flex', background: COLORS.cream, borderRadius: 999, padding: 4 }}>
                  {(
                    [
                      [0, 'Sunday'],
                      [1, 'Monday'],
                    ] as const
                  ).map(([v, label]) => (
                    <button key={v} type="button" disabled={readOnly} onClick={() => set('weekStartsOn', v)} style={segStyle(ws.weekStartsOn === v)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {tab === 'profile' && (
            <section style={cardStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
                <Avatar name={profile.name} src={avatarUrl} size={72} style={{ boxShadow: `0 0 0 3px #fff, 0 0 0 5px ${COLORS.mint}` }} />
                <div>
                  <h2 style={{ ...h2Style, margin: 0 }}>Profile</h2>
                  <div style={{ fontSize: 12, color: '#4a4768' }}>
                    Signed in as <b>{savedProfile.username}</b> · {roleLabel}
                  </div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
                <label style={fieldStyle}>
                  Full name
                  <input style={inputStyle} value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
                </label>
                <label style={fieldStyle}>
                  Username
                  <input style={inputStyle} value={profile.username} onChange={(e) => setProfile({ ...profile, username: e.target.value })} />
                </label>
                <label style={fieldStyle}>
                  Email
                  <input style={inputStyle} type="email" placeholder="you@company.com" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
                </label>
              </div>
              <p style={{ ...helpStyle, marginTop: 10 }}>Your email is where reminder emails are sent.</p>

              <div style={{ margin: '16px 0 6px' }}>
                <PhotoUpload target="user" hasPhoto={Boolean(avatarUrl)} label="profile photo" onChange={setAvatarUrl} />
              </div>

              <h3 style={{ ...h2Style, fontSize: 14, margin: '18px 0 10px' }}>Work</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
                <label style={fieldStyle}>
                  Post
                  <input style={inputStyle} placeholder="e.g. Senior developer" maxLength={100} value={profile.jobTitle} onChange={(e) => setProfile({ ...profile, jobTitle: e.target.value })} />
                </label>
                <label style={fieldStyle}>
                  Company name
                  <input style={inputStyle} maxLength={150} value={profile.companyName} onChange={(e) => setProfile({ ...profile, companyName: e.target.value })} />
                </label>
                <label style={fieldStyle}>
                  Company phone
                  <input style={inputStyle} type="tel" maxLength={40} value={profile.companyPhone} onChange={(e) => setProfile({ ...profile, companyPhone: e.target.value })} />
                </label>
              </div>
              <label style={{ ...fieldStyle, marginTop: 14 }}>
                Company address
                <input style={inputStyle} maxLength={250} value={profile.companyAddress} onChange={(e) => setProfile({ ...profile, companyAddress: e.target.value })} />
              </label>

              <div style={{ ...labelStyle, margin: '18px 0 8px' }}>Working days</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Working days">
                {WEEKDAYS.map((label, d) => {
                  const on = profile.workingDays.includes(d);
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setProfile({ ...profile, workingDays: on ? profile.workingDays.filter((x) => x !== d) : [...profile.workingDays, d].sort((a, b) => a - b) })}
                      style={{ padding: '8px 14px', borderRadius: 999, border: `1px solid ${on ? COLORS.primary : COLORS.border}`, background: on ? COLORS.primary : '#fff', color: on ? '#fff' : COLORS.ink, fontWeight: 600, fontSize: 13, cursor: 'pointer' }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {tab === 'password' && (
            <section style={cardStyle}>
              <h2 style={h2Style}>Password</h2>
              <p style={helpStyle}>Still on the demo password? Change it before you invite your team.</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14 }}>
                <label style={fieldStyle}>
                  Current password
                  <input style={inputStyle} type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
                </label>
                <label style={fieldStyle}>
                  New password
                  <input style={inputStyle} type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
                </label>
                <label style={fieldStyle}>
                  Confirm new password
                  <input style={inputStyle} type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
                </label>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14, fontSize: 12, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: 4 }}>
                  {[0, 1, 2, 3].map((i) => (
                    <i key={i} style={{ width: 30, height: 6, borderRadius: 3, background: i < strengthScore ? (strengthScore >= 3 ? COLORS.mint : '#F5B342') : COLORS.border }} />
                  ))}
                </div>
                <b>{pw.next ? ['Too short', 'Weak', 'Okay', 'Strong', 'Very strong'][strengthScore] : 'Type a new password'}</b>
                <span style={{ color: '#4a4768' }}>At least 8 characters, with a number and a symbol</span>
              </div>
            </section>
          )}
        </div>
      </div>

      <div style={barStyle} role="status">
        <span style={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, background: message && !message.ok ? COLORS.danger : dirty ? '#F5B342' : COLORS.mint }} />
        <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: message && !message.ok ? COLORS.danger : COLORS.ink }}>{message ? message.text : dirty ? 'You have unsaved changes.' : 'All changes saved.'}</span>
        <button type="button" onClick={discard} disabled={!dirty || busy} style={discardStyle}>
          Discard
        </button>
        <button type="button" onClick={save} disabled={!dirty || busy || readOnly} style={{ ...saveStyle, opacity: !dirty || busy ? 0.55 : 1 }}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </AppShell>
  );
}

function Switch({ label, on, disabled, onChange }: { label: string; on: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 700, cursor: disabled ? 'default' : 'pointer' }}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={disabled}
        onClick={() => onChange(!on)}
        style={{ width: 40, height: 22, borderRadius: 11, border: 'none', padding: 2, background: on ? COLORS.primary : '#c9c5ee', cursor: 'inherit', display: 'flex', justifyContent: on ? 'flex-end' : 'flex-start' }}
      >
        <i style={{ width: 18, height: 18, borderRadius: '50%', background: '#fff' }} />
      </button>
      {label}
    </label>
  );
}

const tabsStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 8, width: 190, flexShrink: 0 };
const tabStyle = (on: boolean): CSSProperties => ({ textAlign: 'left', padding: '10px 14px', borderRadius: 10, border: 'none', background: on ? COLORS.primary : 'transparent', color: on ? '#fff' : COLORS.ink, fontWeight: 700, fontSize: 13, cursor: 'pointer', font: 'inherit' });
const cardStyle: CSSProperties = { background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 22, marginBottom: 16 };
const h2Style: CSSProperties = { fontSize: 18, color: COLORS.ink, margin: '0 0 4px' };
const helpStyle: CSSProperties = { fontSize: 13, color: '#4a4768', margin: '0 0 16px', lineHeight: 1.5 };
const noteStyle: CSSProperties = { background: '#fef3c7', color: '#92400e', borderRadius: 12, padding: '10px 14px', fontSize: 13, margin: '0 0 12px' };
const labelStyle: CSSProperties = { fontSize: 12, fontWeight: 700, color: COLORS.ink, marginBottom: 8 };
const dayStyle = (on: boolean): CSSProperties => ({ width: 52, height: 52, borderRadius: 12, border: `1px solid ${on ? COLORS.primary : COLORS.border}`, background: on ? COLORS.primary : '#fff', color: on ? '#fff' : COLORS.ink, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', font: 'inherit', lineHeight: 1.1 });
const checkCardStyle = (on: boolean): CSSProperties => ({ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 12, border: `1px solid ${on ? COLORS.primary : COLORS.border}`, background: on ? '#ecebff' : '#fff', cursor: 'pointer' });
const previewStyle: CSSProperties = { marginTop: 18, background: COLORS.ink, color: '#e3e1f5', borderRadius: 14, padding: '14px 16px', fontSize: 13, lineHeight: 1.5 };
const segStyle = (on: boolean): CSSProperties => ({ padding: '7px 16px', borderRadius: 999, border: 'none', background: on ? COLORS.primary : 'transparent', color: on ? '#fff' : COLORS.ink, fontWeight: 700, fontSize: 12, cursor: 'pointer', font: 'inherit' });
const avatarStyle: CSSProperties = { width: 52, height: 52, borderRadius: '50%', background: COLORS.primary, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 20, boxShadow: `0 0 0 2px #fff, 0 0 0 4px ${COLORS.mint}` };
const fieldStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 700, color: COLORS.ink };
const inputStyle: CSSProperties = { padding: '11px 14px', borderRadius: 12, border: `1px solid ${COLORS.border}`, font: 'inherit', fontSize: 13, fontWeight: 400, background: '#fff' };
const barStyle: CSSProperties = { position: 'fixed', bottom: 20, left: 'calc(220px + (100vw - 220px - min(760px, 100vw - 300px)) / 2)', width: 'min(760px, calc(100vw - 300px))', display: 'flex', alignItems: 'center', gap: 12, background: '#fff', color: COLORS.ink, border: `1px solid ${COLORS.border}`, borderLeft: `4px solid ${COLORS.primary}`, borderRadius: 14, padding: '10px 14px 10px 16px', boxShadow: '0 10px 30px rgba(21,19,43,0.12)', zIndex: 30 };
const discardStyle: CSSProperties = { padding: '8px 14px', borderRadius: 10, border: 'none', background: 'transparent', color: '#4a4768', fontWeight: 600, fontSize: 13, cursor: 'pointer', textDecoration: 'underline' };
const saveStyle: CSSProperties = { padding: '9px 20px', borderRadius: 10, border: 'none', background: COLORS.primary, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' };
