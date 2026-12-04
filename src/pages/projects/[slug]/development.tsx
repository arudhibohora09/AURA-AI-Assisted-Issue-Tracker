import type { GetServerSideProps } from 'next';
import { DateTime } from '@/hooks/useCalendarMode';
import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { EnvironmentType } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { canManageDevelopment } from '@/lib/devAccess';
import { COLORS } from '@/lib/theme';
import { ENVIRONMENT_LABELS, ENVIRONMENT_TYPES, taskKey } from '@/lib/devKeys';
import { LEVEL_LABELS } from '@/lib/versions';
import type { ReleaseLevel } from '@prisma/client';
import AppShell from '@/components/AppShell';

type Env = { name: string; type: EnvironmentType; branch: string };
type ReleaseRow = { id: string; version: string; level: ReleaseLevel; environment: string | null; createdAt: string; tickets: { id: string; key: string; name: string }[] };

type Props = {
  currentUser: { id: string; name: string; role: string };
  project: { slug: string; name: string; keyPrefix: string | null; githubRepo: string | null; smartCommits: boolean };
  canManage: boolean;
  /** Only sent to people who may manage the connection. */
  githubSecret: string | null;
  webhookUrl: string;
  environments: Env[];
  deliveries: { id: string; event: string; summary: string | null; createdAt: string }[];
  exampleNumber: number;
  startVersion: string;
  releases: ReleaseRow[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;
  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({
    where: { slug },
    include: { environments: { orderBy: { createdAt: 'asc' } }, githubDeliveries: { orderBy: { createdAt: 'desc' }, take: 15 } },
  });
  if (!project) return { notFound: true };
  const releases = await prisma.release.findMany({
    where: { projectId: project.id },
    orderBy: [{ major: 'desc' }, { minor: 'desc' }, { bugfix: 'desc' }, { patch: 'desc' }],
    take: 30,
    include: { tasks: { select: { id: true, number: true, name: true }, orderBy: { number: 'asc' } } },
  });

  const canManage = await canManageDevelopment(session.user, project.id);
  const latest = await prisma.task.findFirst({ where: { projectId: project.id }, orderBy: { number: 'desc' }, select: { number: true } });
  const proto = (context.req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0] ?? 'http';

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name, keyPrefix: project.keyPrefix, githubRepo: project.githubRepo, smartCommits: project.smartCommits },
      canManage,
      githubSecret: canManage ? project.githubSecret : null,
      webhookUrl: `${proto}://${context.req.headers.host}/api/webhooks/github`,
      environments: project.environments.map((e) => ({ name: e.name, type: e.type, branch: e.branch ?? '' })),
      deliveries: project.githubDeliveries.map((d) => ({ id: d.id, event: d.event, summary: d.summary, createdAt: d.createdAt.toISOString() })),
      exampleNumber: latest?.number ?? 42,
      startVersion: project.startVersion,
      releases: releases.map((r) => ({
        id: r.id,
        version: r.version,
        level: r.level,
        environment: r.environment,
        createdAt: r.createdAt.toISOString(),
        tickets: r.tasks.map((t) => ({ id: t.id, key: taskKey(project.keyPrefix, t.number), name: t.name })),
      })),
    },
  };
};

async function post(slug: string, body: object) {
  const res = await fetch(`/api/projects/${slug}/development`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

export default function DevelopmentSettings(props: Props) {
  const { currentUser, project, canManage, webhookUrl, exampleNumber } = props;
  const [deliveries, setDeliveries] = useState(props.deliveries);
  const [prefix, setPrefix] = useState(project.keyPrefix ?? '');
  const [savedPrefix, setSavedPrefix] = useState(project.keyPrefix);
  const [repo, setRepo] = useState(project.githubRepo ?? '');
  const [connectedRepo, setConnectedRepo] = useState(project.githubRepo);
  const [secret, setSecret] = useState(props.githubSecret);
  const [smart, setSmart] = useState(project.smartCommits);
  const [envs, setEnvs] = useState<Env[]>(props.environments);
  const [startVersion, setStartVersion] = useState(props.startVersion);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      setMessage({ ok: true, text: label });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Something went wrong' });
    } finally {
      setBusy(false);
    }
  }

  // While the repository is linked but GitHub has not said anything yet, check every few seconds so the
  // page flips to "Connected" by itself the moment the webhook is saved in GitHub.
  const waiting = Boolean(connectedRepo) && deliveries.length === 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/projects/${project.slug}/development`);
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.deliveries) && data.deliveries.length > 0) setDeliveries(data.deliveries);
      } catch {
        // try again on the next tick
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [waiting, project.slug]);

  const key = taskKey(savedPrefix, exampleNumber);
  const updateEnv = (i: number, patch: Partial<Env>) => setEnvs((list) => list.map((e, idx) => (idx === i ? { ...e, ...patch } : e)));

  return (
    <AppShell currentUser={currentUser} project={{ slug: project.slug, name: project.name }}>
      <Link href={`/projects/${project.slug}`} style={{ color: COLORS.primaryDark, fontSize: 13 }} title="Back to the board">
        ← {project.name}
      </Link>
      <h1 style={{ margin: '4px 0 4px', color: COLORS.ink }}>Development</h1>
      <p style={{ color: '#666', margin: '0 0 16px', maxWidth: 720 }}>
        Connect this project&apos;s GitHub repository and tickets update themselves. aura never touches your code: GitHub sends events, aura reads the ticket key in them and updates the ticket.
      </p>

      {message && <div style={{ ...banner, background: message.ok ? COLORS.mintTint : COLORS.dangerBg, color: message.ok ? COLORS.mintText : COLORS.danger }}>{message.text}</div>}
      {!canManage && <div style={{ ...banner, background: '#F3F4F6', color: '#555' }}>Only the project lead, a project manager or an admin can change these settings.</div>}

      <section style={card}>
        <h3 style={h3}>1. Ticket key</h3>
        <p style={hint}>
          Every ticket gets a key: this prefix plus its number. Developers put it in the branch name, commit message or pull request title - that is the only thing that links work to a ticket.
        </p>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input style={{ ...input, width: 140, textTransform: 'uppercase' }} value={prefix} disabled={!canManage} onChange={(e) => setPrefix(e.target.value.toUpperCase())} placeholder="AURA" maxLength={10} />
          {canManage && (
            <button style={primary} disabled={busy || !prefix || prefix === savedPrefix} onClick={() => run('Ticket key saved.', async () => { const d = await post(project.slug, { action: 'prefix', prefix }); setSavedPrefix(d.keyPrefix); })}>
              Save key
            </button>
          )}
        </div>
        <p style={{ ...hint, marginTop: 10 }}>
          Example: branch <code>feature/{key}-fix-login</code> · commit <code>{key} fix button click</code> · pull request <code>{key} Fix login</code>
        </p>
      </section>

      <section style={card}>
        <h3 style={h3}>2. Connect GitHub</h3>
        {!connectedRepo ? (
          <>
            <p style={hint}>Enter the repository this project lives in. aura then gives you the webhook address and secret to add in GitHub.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input style={{ ...input, width: 300 }} value={repo} disabled={!canManage} onChange={(e) => setRepo(e.target.value)} placeholder="my-company/school-site" />
              {canManage && (
                <button style={primary} disabled={busy || !repo.trim()} onClick={() => run('Repository linked. Now add the webhook in GitHub (below).', async () => { const d = await post(project.slug, { action: 'connect', repo }); setConnectedRepo(d.githubRepo); setSecret(d.githubSecret); })}>
                  Connect GitHub
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <p style={{ ...hint, marginBottom: 10 }}>
              Linked to <b style={{ color: COLORS.ink }}>{connectedRepo}</b>.
            </p>
            <div style={{ ...banner, maxWidth: 'none', background: waiting ? '#FEF3C7' : COLORS.mintTint, color: waiting ? '#92400E' : COLORS.mintText }} role="status">
              {waiting
                ? 'Waiting for GitHub… finish the steps below. This turns green by itself once GitHub reaches aura.'
                : <>Connected. GitHub last reached aura <DateTime value={deliveries[0].createdAt} />.</>}
            </div>
            {canManage && secret && waiting && (
              <ol style={{ ...hint, paddingLeft: 20, lineHeight: 1.7 }}>
                <li>
                  <a href={`https://github.com/${connectedRepo}/settings/hooks/new`} target="_blank" rel="noreferrer" style={{ color: COLORS.primaryDark, fontWeight: 600 }}>
                    Open the new-webhook page in GitHub ↗
                  </a>{' '}
                  (you need admin access to the repository).
                </li>
                <li>
                  Payload URL: <Copy text={webhookUrl} />
                  {/localhost|127\.0\.0\.1/.test(webhookUrl) && <span style={{ color: '#B45309' }}> - GitHub cannot reach localhost; use your public address or a tunnel while testing.</span>}
                </li>
                <li>
                  Content type: <code>application/json</code>
                </li>
                <li>
                  Secret: <Copy text={secret} />
                </li>
                <li>
                  Choose <b>Let me select individual events</b> and tick <b>Pushes, Branch or tag creation, Pull requests, Deployment statuses</b>.
                </li>
                <li>
                  Press <b>Add webhook</b>. GitHub sends a test ping and this page confirms the connection.
                </li>
              </ol>
            )}
            {canManage && secret && !waiting && (
              <details style={{ ...hint, marginBottom: 10 }}>
                <summary style={{ cursor: 'pointer' }}>Webhook details (address and secret)</summary>
                <p style={{ margin: '8px 0 4px' }}>
                  Payload URL: <Copy text={webhookUrl} />
                </p>
                <p style={{ margin: '4px 0' }}>
                  Secret: <Copy text={secret} />
                </p>
              </details>
            )}
            {canManage && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button style={secondary} disabled={busy} onClick={() => run('New secret created - update it in GitHub too.', async () => { const d = await post(project.slug, { action: 'regenerate-secret' }); setSecret(d.githubSecret); })}>
                  New secret
                </button>
                <button style={danger} disabled={busy} onClick={() => { if (confirm('Disconnect this repository? Tickets stop updating from GitHub.')) run('Disconnected.', async () => { await post(project.slug, { action: 'disconnect' }); setConnectedRepo(null); setSecret(null); setRepo(''); }); }}>
                  Disconnect
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <section style={card}>
        <h3 style={h3}>3. Environments</h3>
        <p style={hint}>Where this project is deployed and which branch ships there. aura reads GitHub&apos;s deployment events by environment name; an unlisted name is guessed (&quot;prod&quot; means production).</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {envs.map((e, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input style={{ ...input, width: 160 }} value={e.name} disabled={!canManage} onChange={(ev) => updateEnv(i, { name: ev.target.value })} placeholder="Name" />
              <select style={{ ...input, width: 150 }} value={e.type} disabled={!canManage} onChange={(ev) => updateEnv(i, { type: ev.target.value as EnvironmentType })}>
                {ENVIRONMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ENVIRONMENT_LABELS[t]}
                  </option>
                ))}
              </select>
              <input style={{ ...input, width: 160 }} value={e.branch} disabled={!canManage} onChange={(ev) => updateEnv(i, { branch: ev.target.value })} placeholder="Branch (e.g. main)" />
              {canManage && (
                <button style={secondary} onClick={() => setEnvs((l) => l.filter((_, idx) => idx !== i))}>
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
        {canManage && (
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button style={secondary} onClick={() => setEnvs((l) => [...l, { name: '', type: 'DEVELOPMENT', branch: '' }])}>
              + Add environment
            </button>
            <button style={primary} disabled={busy} onClick={() => run('Environments saved.', async () => { await post(project.slug, { action: 'environments', environments: envs }); })}>
              Save environments
            </button>
          </div>
        )}
      </section>

      <section style={card}>
        <h3 style={h3}>4. What happens automatically</h3>
        <p style={hint}>Only stages this project actually uses are touched, and a ticket only ever moves forward.</p>
        <table style={{ borderCollapse: 'collapse', fontSize: 14, width: '100%', maxWidth: 720 }}>
          <tbody>
            {[
              ['Branch created or pushed with the key', 'In Progress'],
              ['Pull request opened', 'Testing in Development'],
              ['Pull request merged into the development branch (and no other PR of the ticket is open)', 'Ready for Staging'],
              ['Deployment to a Staging environment succeeds (or, without deployment events, commits reaching the staging branch)', 'Ready for Testing'],
              ['QA passes it by hand in aura', 'Verification'],
              ['Deployment to Production succeeds (or, without deployment events, commits reaching the production branch)', 'Completed'],
            ].map(([when, to]) => (
              <tr key={when} style={{ borderTop: `1px solid ${COLORS.border}` }}>
                <td style={{ padding: '8px 12px 8px 0', color: '#555' }}>{when}</td>
                <td style={{ padding: '8px 0', fontWeight: 600, whiteSpace: 'nowrap', color: COLORS.ink }}>→ {to}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 14, fontSize: 14, color: '#555' }}>
          <input type="checkbox" checked={smart} disabled={!canManage || busy} onChange={(e) => { const enabled = e.target.checked; setSmart(enabled); run(`Smart commits ${enabled ? 'on' : 'off'}.`, async () => { await post(project.slug, { action: 'smart-commits', enabled }); }); }} style={{ marginTop: 3 }} />
          <span>
            <b style={{ color: COLORS.ink }}>Smart commits.</b> A commit like <code>{key} #comment fixed it #time 2h #done</code> adds a comment, logs time and completes the ticket. Works only when the committer&apos;s email matches an aura user.
          </span>
        </label>
      </section>

      <section style={card}>
        <h3 style={h3}>5. Versions and releases</h3>
        <p style={hint}>
          When a production release is identified (a Production deployment succeeds, or commits reach the production branch), aura gives the project its next version, written X.Y.Z.A, from the tickets that release completed. The highest level among them decides which number goes up, and the numbers after it go back to 0.
        </p>
        <table style={{ borderCollapse: 'collapse', fontSize: 14, width: '100%', maxWidth: 720 }}>
          <tbody>
            {[
              ['X · Major', 'A ticket marked "Architectural change" by a lead: a structural shift.'],
              ['Y · Minor', 'Features, stories, epics, improvements and change requests: something new that keeps the core working.'],
              ['Z · Bug fix', 'Bug fixes, issues and client concerns.'],
              ['A · Patch', 'Miscellaneous maintenance work.'],
            ].map(([n, d]) => (
              <tr key={n} style={{ borderTop: `1px solid ${COLORS.border}` }}>
                <td style={{ padding: '8px 12px 8px 0', fontWeight: 600, whiteSpace: 'nowrap', color: COLORS.ink }}>{n}</td>
                <td style={{ padding: '8px 0', color: '#555' }}>{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '14px 0', flexWrap: 'wrap', fontSize: 14 }}>
          <b style={{ color: COLORS.ink }}>{props.releases.length === 0 ? 'First release gets' : 'Current version'}</b>
          {props.releases.length === 0 ? (
            <>
              <input style={{ ...input, width: 120 }} value={startVersion} disabled={!canManage || busy} onChange={(e) => setStartVersion(e.target.value)} placeholder="1.0.0.0" />
              {canManage && (
                <button style={primary} disabled={busy || !startVersion} onClick={() => run('Starting version saved.', async () => { const d = await post(project.slug, { action: 'start-version', version: startVersion }); setStartVersion(d.startVersion); })}>
                  Save
                </button>
              )}
            </>
          ) : (
            <span style={{ fontSize: 18, fontWeight: 700, color: COLORS.ink }}>{props.releases[0].version}</span>
          )}
        </div>
        {props.releases.length === 0 ? (
          <p style={hint}>No release yet. The first successful production release becomes {startVersion || '1.0.0.0'}.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {props.releases.map((r) => (
              <div key={r.id} style={{ borderTop: `1px solid ${COLORS.border}`, paddingTop: 10 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <b style={{ fontSize: 16, color: COLORS.ink }}>{r.version}</b>
                  <span style={{ color: '#555', fontSize: 13 }}>{LEVEL_LABELS[r.level]}{r.environment ? ` · ${r.environment}` : ''} · <DateTime value={r.createdAt} /></span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 4, fontSize: 13 }}>
                  {r.tickets.map((t) => (
                    <Link key={t.id} href={`/projects/${project.slug}/tasks/${t.id}`} style={{ color: COLORS.primaryDark }}>
                      <span style={{ color: '#999' }}>{t.key}</span> {t.name}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section style={card}>
        <h3 style={h3}>Recent GitHub events</h3>
        {deliveries.length === 0 ? (
          <p style={hint}>Nothing received yet. After adding the webhook, GitHub sends a ping that appears here.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
            {deliveries.map((d) => (
              <div key={d.id} style={{ display: 'flex', gap: 10, color: '#555' }}>
                <span style={{ color: '#999', flex: '0 0 150px' }}><DateTime value={d.createdAt} /></span>
                <b style={{ flex: '0 0 130px', color: COLORS.ink }}>{d.event}</b>
                <span>{d.summary}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}

function Copy({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
      <code style={{ background: '#F3F4F6', padding: '2px 6px', borderRadius: 4, wordBreak: 'break-all' }}>{text}</code>
      <button
        type="button"
        style={{ ...secondary, padding: '2px 8px', fontSize: 12 }}
        onClick={() => {
          navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  );
}

const card: CSSProperties = { background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 12, padding: 18, marginBottom: 16, maxWidth: 820 };
const h3: CSSProperties = { margin: '0 0 6px', color: COLORS.ink, fontSize: 16 };
const hint: CSSProperties = { color: '#666', fontSize: 14, margin: '0 0 12px' };
const input: CSSProperties = { padding: '8px 10px', border: `1px solid ${COLORS.border}`, borderRadius: 8, fontSize: 14 };
const primary: CSSProperties = { padding: '8px 14px', borderRadius: 8, border: 'none', background: COLORS.primary, color: '#fff', fontWeight: 600, cursor: 'pointer' };
const secondary: CSSProperties = { padding: '8px 14px', borderRadius: 8, border: `1px solid ${COLORS.border}`, background: '#fff', color: COLORS.ink, cursor: 'pointer' };
const danger: CSSProperties = { ...secondary, color: COLORS.danger, borderColor: COLORS.danger };
const banner: CSSProperties = { padding: '10px 14px', borderRadius: 8, marginBottom: 14, maxWidth: 820, fontSize: 14 };
