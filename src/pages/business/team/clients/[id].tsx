import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { isBusinessTeam } from '@/lib/leadTypes';
import { clientForDeskById, serializeConcernAttachment, type ConcernAttachmentView } from '@/lib/clientDesk';
import { clientProgress, PROGRESS_COLORS, type ClientProgress, type ConcernStatusKey } from '@/lib/concernTypes';
import { STATUS_LABELS } from '@/lib/statusFlow';
import { taskKey } from '@/lib/devKeys';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';
import Avatar from '@/components/Avatar';
import { useFormatDate } from '@/hooks/useCalendarMode';

type ConcernRow = {
  id: string;
  subject: string;
  description: string;
  priority: string;
  status: ConcernStatusKey;
  resolution: string | null;
  createdAt: string;
  attachments: ConcernAttachmentView[];
  progress: ClientProgress;
  ticket: { id: string; key: string; status: string; slug: string } | null;
  forwardedBy: string | null;
};

type Props = {
  currentUser: { id: string; name: string; role: string };
  client: { id: string; companyName: string; logoUrl: string | null; contactName: string; email: string; projectId: string; projectName: string; projectSlug: string; ownerName: string | null; isActive: boolean };
  concerns: ConcernRow[];
  awaitingReply: boolean;
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (!isBusinessTeam(session.user.role)) return { redirect: { destination: '/business', permanent: false } };

  const id = context.params?.id;
  if (typeof id !== 'string') return { notFound: true };
  const profile = await clientForDeskById(session.user, id);
  if (!profile) return { notFound: true };

  const [concerns, lastMessage, project] = await Promise.all([
    prisma.clientConcern.findMany({
      where: { clientUserId: profile.userId },
      orderBy: { createdAt: 'desc' },
      include: { attachments: true, task: { select: { id: true, number: true, status: true } }, forwardedBy: { select: { name: true } } },
    }),
    prisma.clientMessage.findFirst({ where: { projectId: profile.projectId, clientUserId: profile.userId }, orderBy: { createdAt: 'desc' }, select: { senderId: true } }),
    prisma.project.findUnique({ where: { id: profile.projectId }, select: { keyPrefix: true, slug: true } }),
  ]);

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      client: {
        id: profile.id,
        companyName: profile.companyName,
        logoUrl: profile.logoUrl ?? null,
        contactName: profile.user.name,
        email: profile.user.email,
        projectId: profile.projectId,
        projectName: profile.project.name,
        projectSlug: profile.project.slug,
        ownerName: profile.owner?.name ?? null,
        isActive: profile.user.isActive,
      },
      concerns: concerns.map((c) => ({
        id: c.id,
        subject: c.subject,
        description: c.description,
        priority: c.priority,
        status: c.status,
        resolution: c.resolution,
        createdAt: c.createdAt.toISOString(),
        attachments: c.attachments.map(serializeConcernAttachment),
        progress: clientProgress(c.status, c.task?.status ?? null),
        ticket: c.task && project ? { id: c.task.id, key: taskKey(project.keyPrefix, c.task.number), status: c.task.status, slug: project.slug } : null,
        forwardedBy: c.forwardedBy?.name ?? null,
      })),
      awaitingReply: Boolean(lastMessage && lastMessage.senderId === profile.userId),
    },
  };
};

const PRIORITY_LABELS: Record<string, string> = { LOW: 'Low', NORMAL: 'Medium', HIGH: 'High', URGENT: 'Urgent' };
type Tab = 'triage' | 'dev' | 'closed';

type Lane = 'client' | 'devs';

export default function ClientDesk({ currentUser, client, concerns: initialConcerns, awaitingReply }: Props) {
  const router = useRouter();
  const fmt = useFormatDate();
  const concerns = initialConcerns; // props refresh after each action (router.replace), so no local copy
  const triage = concerns.filter((c) => c.status === 'NEW');
  const withDev = concerns.filter((c) => c.status === 'FORWARDED');
  const closed = concerns.filter((c) => c.status === 'RESOLVED' || c.status === 'DECLINED');
  const [tab, setTab] = useState<Tab>(triage.length > 0 || withDev.length === 0 ? 'triage' : 'dev');
  const [openForm, setOpenForm] = useState<{ id: string; mode: 'forward' | 'resolve' | 'decline' } | null>(null);
  const shown = tab === 'triage' ? triage : tab === 'dev' ? withDev : closed;

  const [newIssue, setNewIssue] = useState(false);
  const messagesHref = `/business/team/clients/${client.id}/messages`;
  const askLane = (lane: Lane) => router.push(lane === 'devs' ? `${messagesHref}?lane=devs` : messagesHref);

  return (
    <BusinessTeamShell currentUser={currentUser} chatProjectSlug={client.projectSlug} hideChat wide>
      <Link href="/business/team/clients" style={{ color: COLORS.primary, fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>
        ← Clients
      </Link>

      <section style={{ ...card, marginTop: 10, padding: '14px 18px' }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <Avatar name={client.companyName} src={client.logoUrl} size={44} square />
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <h1 style={{ margin: 0, color: COLORS.ink, fontSize: 20 }}>{client.companyName}</h1>
            <div style={{ fontSize: 12, color: '#777', marginTop: 2 }}>
              {client.contactName} · {client.email} · {client.projectName}
              {!client.isActive && <span style={{ color: '#991B1B', fontWeight: 700 }}> · Portal access off</span>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link href={messagesHref} style={awaitingReply ? { ...linkButton, background: COLORS.primary, borderColor: COLORS.primary, color: '#fff' } : linkButton} title={awaitingReply ? 'The client is waiting for your reply' : 'Open the conversations'}>
              {awaitingReply ? 'Messages · reply needed' : 'Messages'}
            </Link>
            <Link href={`/business/team/projects/${client.projectSlug}`} style={linkButton}>
              Project
            </Link>
          </div>
        </div>
      </section>

      <div style={{ marginTop: 20 }}>
        {newIssue ? (
          <NewIssueForm
            projectId={client.projectId}
            projectName={client.projectName}
            onCancel={() => setNewIssue(false)}
            onDone={() => {
              setNewIssue(false);
              router.replace(router.asPath);
            }}
          />
        ) : null}
        <section style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h2 style={h2}>Concerns</h2>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" style={primary} onClick={() => setNewIssue(true)} title="Raise an issue for the developers yourself, without waiting for the client to report it">
                + New issue for developers
              </button>
              {([['triage', 'Needs triage', triage.length], ['dev', 'With developers', withDev.length], ['closed', 'Closed', closed.length]] as const).map(([key, label, count]) => (
                <button key={key} type="button" onClick={() => setTab(key)} style={pill(tab === key)}>
                  {label} {count}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
            {shown.map((c) => (
              <ConcernCard
                key={c.id}
                c={c}
                fmt={fmt}
                openMode={openForm?.id === c.id ? openForm.mode : null}
                onOpen={(mode) => setOpenForm(mode ? { id: c.id, mode } : null)}
                onAsk={askLane}
                onDone={() => {
                  setOpenForm(null);
                  router.replace(router.asPath);
                }}
              />
            ))}
            {shown.length === 0 && (
              <div style={emptyBox}>
                <div style={{ fontSize: 28 }}>{tab === 'triage' ? '🎉' : tab === 'dev' ? '🛠️' : '📭'}</div>
                <p style={{ margin: '6px 0 0', color: '#6B6890', fontSize: 14 }}>{tab === 'triage' ? 'Nothing waiting. New concerns from this client land here.' : tab === 'dev' ? 'Nothing is with the developers right now.' : 'No closed concerns yet.'}</p>
              </div>
            )}
          </div>
        </section>
      </div>
    </BusinessTeamShell>
  );
}

/** BD raises an issue for the developers directly, with their own title and brief. */
function NewIssueForm({ projectId, projectName, onCancel, onDone }: { projectId: string; projectName: string; onCancel: () => void; onDone: () => void }) {
  const [title, setTitle] = useState('');
  const [brief, setBrief] = useState('');
  const [priority, setPriority] = useState('NORMAL');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/business/team/projects/${projectId}/issues`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, brief, priority }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || 'Could not raise the issue');
      onDone();
    } catch {
      setError('Network error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={{ ...card, marginBottom: 14 }}>
      <h2 style={h2}>New issue for the {projectName} developers</h2>
      <div style={{ ...formBox, marginTop: 10 }}>
        <label style={lbl}>
          Title
          <input style={input} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </label>
        <label style={lbl}>
          Brief (what is wrong or needed, where, and what the client expects)
          <textarea style={{ ...input, minHeight: 100 }} value={brief} onChange={(e) => setBrief(e.target.value)} />
        </label>
        <label style={{ ...lbl, maxWidth: 200 }}>
          Priority
          <select style={input} value={priority} onChange={(e) => setPriority(e.target.value)}>
            {Object.entries(PRIORITY_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <p style={{ ...hint, margin: 0 }}>It goes to the project backlog. The developers will not see the client&rsquo;s name, messages or contact details. Add files from the ticket afterwards.</p>
        {error && <p style={{ color: COLORS.danger, fontSize: 13, margin: 0 }}>{error}</p>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" style={primary} disabled={busy || !title.trim() || !brief.trim()} onClick={submit}>
            {busy ? 'Sending…' : 'Send to developers'}
          </button>
          <button type="button" style={ghost} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </section>
  );
}

function ConcernCard({ c, fmt, openMode, onOpen, onAsk, onDone }: { c: ConcernRow; fmt: (d: string) => string; openMode: 'forward' | 'resolve' | 'decline' | null; onOpen: (m: 'forward' | 'resolve' | 'decline' | null) => void; onAsk: (lane: Lane) => void; onDone: () => void }) {
  const [title, setTitle] = useState(c.subject);
  const [brief, setBrief] = useState(c.description);
  const [priority, setPriority] = useState(c.priority);
  const [files, setFiles] = useState<Set<string>>(new Set(c.attachments.map((a) => a.id)));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logMinutes, setLogMinutes] = useState('');
  const [logNote, setLogNote] = useState('');
  const [showLog, setShowLog] = useState(false);
  const [logMsg, setLogMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function logTime() {
    if (!c.ticket) return;
    setBusy(true);
    setLogMsg(null);
    try {
      const res = await fetch(`/api/tasks/${c.ticket.id}/timelog`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ minutes: Number(logMinutes), note: logNote }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setLogMsg({ ok: false, text: data.error || 'Could not log time' });
      setLogMsg({ ok: true, text: `Logged ${data.entry.minutes} min. ${data.todayMinutes} min today.` });
      setLogMinutes('');
      setLogNote('');
    } catch {
      setLogMsg({ ok: false, text: 'Network error' });
    } finally {
      setBusy(false);
    }
  }

  async function call(body: object) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/business/team/concerns/${c.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error || 'Something went wrong');
      onDone();
    } catch {
      setError('Network error');
    } finally {
      setBusy(false);
    }
  }

  const tone = PROGRESS_COLORS[c.progress.tone];
  return (
    <article style={{ border: `1px solid ${COLORS.border}`, borderLeft: `4px solid ${PRIORITY_ACCENT[c.priority] ?? COLORS.border}`, borderRadius: 12, padding: '12px 16px', background: '#fff', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '4px 28px', alignItems: 'start' }}>
      <div style={{ minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <strong style={{ color: COLORS.ink }}>{c.subject}</strong>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {(c.priority === 'HIGH' || c.priority === 'URGENT') && <span style={{ ...badge, background: '#FEF3C7', color: '#92400E' }}>{PRIORITY_LABELS[c.priority]}</span>}
          <span style={{ ...badge, background: tone.bg, color: tone.fg }} title="What the client sees">
            {c.progress.label}
          </span>
        </span>
      </div>
      <div style={{ fontSize: 11, color: '#999', marginTop: 2 }}>Raised {fmt(c.createdAt)}</div>
      <p style={{ margin: '6px 0', fontSize: 13, color: '#333', whiteSpace: 'pre-wrap', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
        {c.description}
      </p>
      {c.attachments.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          {c.attachments.map((a) =>
            a.kind === 'IMAGE' ? (
              <a key={a.id} href={a.url} target="_blank" rel="noreferrer" title={a.filename}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.url} alt={a.filename} style={{ height: 40, borderRadius: 6, border: `1px solid ${COLORS.border}` }} />
              </a>
            ) : (
              <a key={a.id} href={a.url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: COLORS.primary }}>
                {a.filename}
              </a>
            )
          )}
        </div>
      )}

      </div>
      <div style={{ minWidth: 0 }}>
      {c.status === 'FORWARDED' && c.ticket && (
        <div style={{ ...note_, background: '#F5F4FF' }}>
          Developer ticket{' '}
          <Link href={`/projects/${c.ticket.slug}/tasks/${c.ticket.id}`} style={{ color: COLORS.primary, fontWeight: 700 }}>
            {c.ticket.key}
          </Link>{' '}
          is <b>{STATUS_LABELS[c.ticket.status as keyof typeof STATUS_LABELS] ?? c.ticket.status}</b>
          .
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <button type="button" style={ghost} onClick={() => onAsk('devs')}>
              🛠️ Ask the developers
            </button>
            <button type="button" style={ghost} onClick={() => onAsk('client')}>
              💬 Update the client
            </button>
            <button type="button" style={ghost} onClick={() => setShowLog((v) => !v)}>
              {showLog ? 'Hide time log' : '⏱ Log time'}
            </button>
          </div>
          {showLog && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
              <input type="number" min={1} value={logMinutes} onChange={(e) => setLogMinutes(e.target.value)} placeholder="Minutes" aria-label="Minutes to log" style={{ ...input, width: 90, padding: '6px 10px' }} />
              <input value={logNote} onChange={(e) => setLogNote(e.target.value)} placeholder="Note (optional)" aria-label="Time log note" style={{ ...input, flex: '1 1 140px', width: 'auto', padding: '6px 10px' }} />
              <button type="button" style={{ ...primary, padding: '7px 14px' }} disabled={busy || !(Number(logMinutes) > 0)} onClick={logTime}>
                Log
              </button>
            </div>
          )}
          {logMsg && <div style={{ fontSize: 12, marginTop: 4, color: logMsg.ok ? '#166534' : COLORS.danger }}>{logMsg.text}</div>}
        </div>
      )}
      {c.resolution && (
        <div style={{ ...note_, background: '#F3F4F6' }}>
          <b>Told the client:</b> {c.resolution}
        </div>
      )}

      {c.status === 'NEW' && !openMode && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <button type="button" style={primary} onClick={() => onOpen('forward')}>
            Forward to developers
          </button>
          <button type="button" style={ghost} onClick={() => onAsk('client')} title="Ask the client a question before deciding">
            💬 Ask the client
          </button>
          <button type="button" style={ghost} onClick={() => onOpen('resolve')}>
            Resolve myself
          </button>
          <button type="button" style={ghost} onClick={() => onOpen('decline')}>
            Decline
          </button>
        </div>
      )}
      {(c.status === 'RESOLVED' || c.status === 'DECLINED') && !c.ticket && (
        <button type="button" style={{ ...ghost, marginTop: 8 }} disabled={busy} onClick={() => call({ action: 'reopen' })}>
          Reopen
        </button>
      )}

      {openMode === 'forward' && (
        <div style={formBox}>
          <label style={lbl}>
            Title for developers
            <input style={input} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label style={lbl}>
            Your brief (what the developers need to know)
            <textarea style={{ ...input, minHeight: 110 }} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="What is broken, where, how to reproduce it, what the client expects." />
          </label>
          <label style={{ ...lbl, maxWidth: 200 }}>
            Priority
            <select style={input} value={priority} onChange={(e) => setPriority(e.target.value)}>
              {Object.entries(PRIORITY_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          {c.attachments.length > 0 && (
            <fieldset style={{ border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: '6px 10px', margin: 0 }}>
              <legend style={{ fontSize: 12, color: '#666' }}>Share with developers</legend>
              {c.attachments.map((a) => (
                <label key={a.id} style={{ display: 'flex', gap: 6, fontSize: 13, alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={files.has(a.id)}
                    onChange={(e) =>
                      setFiles((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(a.id);
                        else next.delete(a.id);
                        return next;
                      })
                    }
                  />
                  {a.filename}
                </label>
              ))}
            </fieldset>
          )}
          <p style={{ ...hint, margin: 0 }}>The developers will not see the client&rsquo;s name, messages or contact details.</p>
          {error && <p style={{ color: COLORS.danger, fontSize: 13, margin: 0 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" style={primary} disabled={busy || !brief.trim()} onClick={() => call({ action: 'forward', title, brief, priority, attachmentIds: [...files] })}>
              {busy ? 'Forwarding…' : 'Send to developers'}
            </button>
            <button type="button" style={ghost} onClick={() => onOpen(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {(openMode === 'resolve' || openMode === 'decline') && (
        <div style={formBox}>
          <label style={lbl}>
            {openMode === 'resolve' ? 'Note to the client (optional)' : 'Why is this being closed? The client will read it.'}
            <textarea style={{ ...input, minHeight: 70 }} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {error && <p style={{ color: COLORS.danger, fontSize: 13, margin: 0 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" style={primary} disabled={busy || (openMode === 'decline' && !note.trim())} onClick={() => call({ action: openMode, resolution: note })}>
              {busy ? 'Saving…' : openMode === 'resolve' ? 'Mark resolved' : 'Close concern'}
            </button>
            <button type="button" style={ghost} onClick={() => onOpen(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      </div>
    </article>
  );
}

const card: CSSProperties = { background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 18 };
const h2: CSSProperties = { fontSize: 16, color: COLORS.ink, margin: 0 };
const hint: CSSProperties = { color: '#666', fontSize: 13, margin: '0 0 12px' };
const badge: CSSProperties = { padding: '2px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700 };
const note_: CSSProperties = { fontSize: 13, color: '#333', padding: '8px 10px', borderRadius: 8, marginTop: 6 };
const formBox: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10, padding: 12, background: '#FAFAFE', borderRadius: 12, border: `1px solid ${COLORS.border}` };
const lbl: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#444' };
const input: CSSProperties = { padding: '9px 12px', borderRadius: 10, border: `1px solid ${COLORS.border}`, font: 'inherit', fontSize: 14, background: '#fff', width: '100%', boxSizing: 'border-box' };
const primary: CSSProperties = { padding: '7px 14px', borderRadius: 999, border: 'none', background: COLORS.primary, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' };
const ghost: CSSProperties = { padding: '7px 14px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', color: COLORS.ink, fontWeight: 600, fontSize: 13, cursor: 'pointer' };
const pill = (on: boolean): CSSProperties => ({ padding: '7px 14px', borderRadius: 999, border: `1px solid ${on ? COLORS.primary : COLORS.border}`, background: on ? COLORS.primary : '#fff', color: on ? '#fff' : COLORS.ink, fontWeight: 600, fontSize: 13, cursor: 'pointer' });

const PRIORITY_ACCENT: Record<string, string> = { LOW: '#9CA3AF', NORMAL: '#3B82F6', HIGH: '#F59E0B', URGENT: '#DC2626' };

const linkButton: CSSProperties = { padding: '8px 16px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', color: COLORS.primary, fontWeight: 700, fontSize: 13, textDecoration: 'none' };
const emptyBox: CSSProperties = { textAlign: 'center', padding: '30px 12px', borderRadius: 14, background: '#FAFAFE', border: `1px dashed ${COLORS.border}` };
