import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { canManageLeads, isBusinessManager, LEAD_COLORS, LEAD_LABELS, LEAD_STATUSES, type LeadStatusKey } from '@/lib/leadTypes';
import { canAccessProject, clientScope, leadScope } from '@/lib/businessAccess';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';
import { useFormatDate, DateTime } from '@/hooks/useCalendarMode';

type Props = {
  currentUser: { name: string; role: string };
  isManager: boolean;
  project: { id: string; slug: string; name: string; clientName: string; leadKey: string | null; leadOrigins: string[] };
  leadCounts: Record<LeadStatusKey, number>;
  recentLeads: { id: string; name: string; company: string | null; status: LeadStatusKey; createdAt: string }[];
  team: { id: string; name: string; assigned: boolean }[];
  clients: { id: string; companyName: string; contactName: string }[];
  meetings: { id: string; title: string; startsAt: string }[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (!canManageLeads(session.user.role)) return { redirect: { destination: '/business', permanent: false } };

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };
  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project || !(await canAccessProject(session.user, project.id))) return { notFound: true };

  const [leadWhere, assignable, assigned] = await Promise.all([
    leadScope(session.user),
    prisma.user.findMany({ where: { isActive: true, role: 'SALES' }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.projectBusinessMember.findMany({ where: { projectId: project.id }, select: { userId: true } }),
  ]);

  const [leads, clients, meetings] = await Promise.all([
    prisma.lead.findMany({ where: { projectId: project.id, ...leadWhere }, orderBy: { createdAt: 'desc' }, select: { id: true, name: true, company: true, status: true, createdAt: true } }),
    prisma.clientProfile.findMany({ where: { projectId: project.id, ...clientScope(session.user) }, orderBy: { companyName: 'asc' }, select: { id: true, companyName: true, user: { select: { name: true } } } }),
    prisma.projectMeeting.findMany({ where: { projectId: project.id, startsAt: { gte: new Date() } }, orderBy: { startsAt: 'asc' }, take: 5, select: { id: true, title: true, startsAt: true } }),
  ]);

  const leadCounts = Object.fromEntries(LEAD_STATUSES.map((s) => [s, leads.filter((l) => l.status === s).length])) as Record<LeadStatusKey, number>;

  return {
    props: {
      currentUser: { name: session.user.name, role: session.user.role },
      isManager: isBusinessManager(session.user.role),
      project: { id: project.id, slug: project.slug, name: project.name, clientName: project.clientName, leadKey: project.leadKey, leadOrigins: project.leadOrigins },
      leadCounts,
      recentLeads: leads.slice(0, 5).map((l) => ({ id: l.id, name: l.name, company: l.company, status: l.status, createdAt: l.createdAt.toISOString() })),
      team: assignable.map((u) => ({ id: u.id, name: u.name, assigned: assigned.some((a) => a.userId === u.id) })),
      clients: clients.map((c) => ({ id: c.id, companyName: c.companyName, contactName: c.user.name })),
      meetings: meetings.map((m) => ({ id: m.id, title: m.title, startsAt: m.startsAt.toISOString() })),
    },
  };
};

function snippet(origin: string, key: string): string {
  return `<!-- aura contact form: paste where the form should appear -->
<form id="aura-contact">
  <input name="name" placeholder="Your name" required>
  <input name="email" type="email" placeholder="Email" required>
  <input name="company" placeholder="School / company (optional)">
  <textarea name="message" placeholder="How can we help?" required></textarea>
  <!-- spam trap: leave hidden and empty -->
  <input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px">
  <button type="submit">Send</button>
  <p id="aura-contact-status"></p>
</form>
<script>
  document.getElementById('aura-contact').addEventListener('submit', async function (e) {
    e.preventDefault();
    var status = document.getElementById('aura-contact-status');
    var res = await fetch('${origin}/api/public/leads/${key}', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(e.target)))
    });
    var data = await res.json().catch(function () { return {}; });
    status.textContent = res.ok ? 'Thanks! We will be in touch soon.' : (data.error || 'Something went wrong.');
    if (res.ok) e.target.reset();
  });
</script>`;
}

export default function ProjectWorkspace({ currentUser, isManager, project, leadCounts, recentLeads, team, clients, meetings }: Props) {
  const router = useRouter();
  const fmt = useFormatDate();
  const [origin, setOrigin] = useState('');
  const [leadKey, setLeadKey] = useState(project.leadKey);
  const [origins, setOrigins] = useState(project.leadOrigins.join('\n'));
  const [picked, setPicked] = useState<string[]>(team.filter((u) => u.assigned).map((u) => u.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Show the address of wherever this CRM is actually running.
  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => {
    setLeadKey(project.leadKey);
    setOrigins(project.leadOrigins.join('\n'));
  }, [project.leadKey, project.leadOrigins]);

  async function connection(action: 'enable' | 'regenerate' | 'disable' | 'origins') {
    if (action === 'regenerate' && !window.confirm('Generate a new key? The website must be updated with it, or its contact form stops delivering.')) return;
    if (action === 'disable' && !window.confirm('Switch off website enquiries for this project? Its contact form stops delivering.')) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(`/api/business/team/projects/${project.id}/leads-connection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, origins: origins.split('\n').map((o) => o.trim()).filter(Boolean) }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Something went wrong');
        return;
      }
      setLeadKey(json.leadKey);
      setOrigins((json.leadOrigins as string[]).join('\n'));
      setInfo(action === 'origins' ? 'Allowed websites saved.' : null);
      await router.replace(router.asPath);
    } catch {
      setError('Network error');
    } finally {
      setBusy(false);
    }
  }

  async function saveTeam() {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(`/api/business/team/projects/${project.id}/members`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userIds: picked }) });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to save the team');
        return;
      }
      setInfo('Project team saved.');
    } catch {
      setError('Network error');
    } finally {
      setBusy(false);
    }
  }

  const code = leadKey && origin ? snippet(origin, leadKey) : '';
  const total = LEAD_STATUSES.reduce((n, s) => n + leadCounts[s], 0);

  return (
    <BusinessTeamShell currentUser={currentUser} chatProjectSlug={project.slug}>
      <Link href="/business/team/projects" style={{ color: COLORS.primaryDark, fontSize: 13 }} title="Back to all projects">
        ← Projects
      </Link>
      <h1 style={{ color: COLORS.ink, margin: '4px 0 0', fontSize: 32 }}>{project.name}</h1>
      <p style={{ margin: '4px 0 0', fontSize: 13, color: '#4a4768' }}>{project.clientName}</p>
      <Link href={`/business/team/projects/${project.slug}/files`} style={{ color: COLORS.primaryDark, fontSize: 13, fontWeight: 600 }} title="Project documents and files shared with clients">
        Files →
      </Link>

      {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 8, marginTop: 12 }}>{error}</p>}
      {info && <p style={{ color: COLORS.mintText, background: COLORS.mintTint, padding: '8px 12px', borderRadius: 8, marginTop: 12 }}>{info}</p>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginTop: 18, alignItems: 'start' }}>
        <section style={card}>
          <div style={head}>
            <h2 style={h2}>Leads</h2>
            <Link href={`/business/team/leads?project=${project.slug}`} style={more}>
              Open inbox →
            </Link>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
            {LEAD_STATUSES.map((s) => (
              <span key={s} style={{ ...chip, color: LEAD_COLORS[s], background: `${LEAD_COLORS[s]}1A` }}>
                {LEAD_LABELS[s]} {leadCounts[s]}
              </span>
            ))}
          </div>
          {recentLeads.map((l) => (
            <Link key={l.id} href={`/business/team/leads/${l.id}`} style={rowLink}>
              <span>
                <b>{l.name}</b>
                {l.company && <span style={{ color: '#4a4768' }}> · {l.company}</span>}
              </span>
              <span style={{ color: '#888', fontSize: 12 }}>{fmt(l.createdAt)}</span>
            </Link>
          ))}
          {total === 0 && <p style={empty}>No enquiries for this project yet.</p>}
        </section>

        <section style={card}>
          <div style={head}>
            <h2 style={h2}>Website contact form</h2>
            <span style={{ ...chip, background: leadKey ? COLORS.mintTint : '#f2f1ed', color: leadKey ? COLORS.mintText : '#666' }}>{leadKey ? 'Connected' : 'Not connected'}</span>
          </div>
          {!leadKey ? (
            <>
              <p style={{ fontSize: 13, color: '#4a4768' }}>Connect this project&apos;s website so that what visitors send through its contact form arrives here as leads.</p>
              {isManager ? (
                <button type="button" style={primary} disabled={busy} onClick={() => connection('enable')}>
                  Connect website
                </button>
              ) : (
                <p style={empty}>Ask the business manager to connect this website.</p>
              )}
            </>
          ) : (
            <>
              <p style={{ fontSize: 13, color: '#4a4768', margin: '10px 0 6px' }}>Paste this into the website where the contact form should appear. Anything sent through it lands in this project&apos;s Leads.</p>
              <pre style={codeStyle}>{code || 'Loading…'}</pre>
              <button type="button" style={ghost} onClick={() => navigator.clipboard?.writeText(code).then(() => setInfo('Snippet copied.'))} disabled={!code}>
                Copy snippet
              </button>
              {isManager && (
                <div style={{ marginTop: 16 }}>
                  <label style={{ fontSize: 13, color: '#444', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    Only accept enquiries from these websites (one per line, optional)
                    <textarea style={{ ...field, minHeight: 64 }} value={origins} onChange={(e) => setOrigins(e.target.value)} placeholder="https://myschool.edu.np" />
                  </label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                    <button type="button" style={ghost} disabled={busy} onClick={() => connection('origins')}>
                      Save allowed websites
                    </button>
                    <button type="button" style={ghost} disabled={busy} onClick={() => connection('regenerate')}>
                      New key
                    </button>
                    <button type="button" style={{ ...ghost, color: COLORS.danger }} disabled={busy} onClick={() => connection('disable')}>
                      Disconnect
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        <section style={card}>
          <div style={head}>
            <h2 style={h2}>Clients</h2>
            <Link href="/business/team/clients" style={more}>
              All clients →
            </Link>
          </div>
          {clients.map((c) => (
            <Link key={c.id} href={`/business/team/billing/${c.id}`} style={rowLink}>
              <b>{c.companyName}</b>
              <span style={{ color: '#4a4768', fontSize: 12 }}>{c.contactName}</span>
            </Link>
          ))}
          {clients.length === 0 && <p style={empty}>No client portals on this project yet.</p>}
        </section>

        <section style={card}>
          <h2 style={h2}>Team on this project</h2>
          <p style={{ fontSize: 12, color: '#4a4768', margin: '4px 0 8px' }}>The business manager always sees every project. Members only see the projects they are on.</p>
          {team.map((u) => (
            <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, padding: '4px 0' }}>
              <input type="checkbox" disabled={!isManager} checked={picked.includes(u.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, u.id] : p.filter((x) => x !== u.id)))} />
              {u.name}
            </label>
          ))}
          {team.length === 0 && <p style={empty}>No business development members yet. Add them on the Team page.</p>}
          {isManager && team.length > 0 && (
            <button type="button" style={{ ...ghost, marginTop: 8 }} disabled={busy} onClick={saveTeam}>
              Save team
            </button>
          )}
        </section>

        <section style={card}>
          <h2 style={h2}>Upcoming meetings</h2>
          {meetings.map((m) => (
            <div key={m.id} style={{ ...rowLink, cursor: 'default' }}>
              <b>{m.title}</b>
              <span style={{ color: '#4a4768', fontSize: 12 }}><DateTime value={m.startsAt} /></span>
            </div>
          ))}
          {meetings.length === 0 && <p style={empty}>No meetings scheduled.</p>}
        </section>
      </div>
    </BusinessTeamShell>
  );
}

const card: CSSProperties = { background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 18 };
const head: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 };
const h2: CSSProperties = { fontSize: 15, color: COLORS.ink, margin: 0 };
const more: CSSProperties = { fontSize: 12, color: COLORS.primaryDark, textDecoration: 'none', fontWeight: 600 };
const chip: CSSProperties = { borderRadius: 999, padding: '3px 10px', fontSize: 11, fontWeight: 700 };
const rowLink: CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: `1px solid ${COLORS.border}`, fontSize: 13, textDecoration: 'none', color: 'inherit' };
const empty: CSSProperties = { fontSize: 13, color: '#888', margin: '10px 0 0' };
const primary: CSSProperties = { padding: '9px 18px', borderRadius: 999, border: 'none', background: COLORS.primary, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' };
const ghost: CSSProperties = { padding: '8px 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', color: COLORS.ink, fontWeight: 600, fontSize: 12, cursor: 'pointer' };
const field: CSSProperties = { padding: '9px 12px', borderRadius: 10, border: `1px solid ${COLORS.border}`, font: 'inherit', background: '#fff', width: '100%', boxSizing: 'border-box' };
const codeStyle: CSSProperties = { background: COLORS.ink, color: '#e3e1f5', borderRadius: 10, padding: 12, fontSize: 11, lineHeight: 1.5, overflow: 'auto', maxHeight: 220, margin: '0 0 8px', whiteSpace: 'pre' };
