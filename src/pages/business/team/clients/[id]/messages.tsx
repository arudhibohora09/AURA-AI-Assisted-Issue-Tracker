import type { GetServerSideProps } from 'next';
import type { CSSProperties } from 'react';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { prisma } from '@/lib/prisma';
import { requireBusinessTeam } from '@/lib/auth';
import { isBusinessTeam } from '@/lib/leadTypes';
import { clientForDeskById } from '@/lib/clientDesk';
import { serializeClientMessage, type ClientChatMessage } from '@/lib/clientChat';
import type { UploadKind } from '@/lib/chatFiles';
import { COLORS } from '@/lib/theme';
import BusinessTeamShell from '@/components/BusinessTeamShell';
import ClientChatMessageList from '@/components/ClientChatMessageList';
import ClientChatComposer from '@/components/ClientChatComposer';
import BdChatPanel from '@/components/BdChatPanel';

type Props = {
  currentUser: { id: string; name: string; role: string };
  client: { id: string; companyName: string; logoUrl: string | null; contactName: string; email: string; projectName: string; projectSlug: string };
  messages: ClientChatMessage[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireBusinessTeam(context);
  if ('redirect' in session) return session;
  if (!isBusinessTeam(session.user.role)) return { redirect: { destination: '/business', permanent: false } };

  const id = context.params?.id;
  if (typeof id !== 'string') return { notFound: true };
  const profile = await clientForDeskById(session.user, id);
  if (!profile) return { notFound: true };

  const messages = await prisma.clientMessage.findMany({
    where: { projectId: profile.projectId, clientUserId: profile.userId },
    orderBy: { createdAt: 'asc' },
    include: { sender: true, attachments: true },
  });

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      client: {
        id: profile.id,
        companyName: profile.companyName,
        logoUrl: profile.logoUrl ?? null,
        contactName: profile.user.name,
        email: profile.user.email,
        projectName: profile.project.name,
        projectSlug: profile.project.slug,
      },
      messages: messages.map(serializeClientMessage),
    },
  };
};

/** A full-page conversation with one client. The Desk has the concerns; this is just the chat. */
export default function ClientMessages({ currentUser, client, messages: initialMessages }: Props) {
  const [messages, setMessages] = useState(initialMessages);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const [lane, setLane] = useState<'client' | 'devs'>(router.query.lane === 'devs' ? 'devs' : 'client');
  const [devUnread, setDevUnread] = useState(0);
  const [clientUnread, setClientUnread] = useState(0);
  const laneRef = useRef(lane);
  laneRef.current = lane;
  const lastMessage = messages[messages.length - 1];
  const awaitingReply = Boolean(lastMessage && lastMessage.fromClient);
  const seen = useRef(new Set(initialMessages.map((m) => m.id)));
  const base = `/api/business/team/clients/${client.id}/messages`;

  function addMessage(m: ClientChatMessage) {
    if (seen.current.has(m.id)) return;
    seen.current.add(m.id);
    setMessages((prev) => [...prev, m]);
    if (m.fromClient && laneRef.current !== 'client') setClientUnread((u) => u + 1);
  }

  function pickLane(next: 'client' | 'devs') {
    setLane(next);
    if (next === 'client') setClientUnread(0);
    else setDevUnread(0);
  }

  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(base);
        if (!res.ok) return;
        for (const m of (await res.json()).messages as ClientChatMessage[]) addMessage(m);
      } catch {
        // try again on the next tick
      }
    }, 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  async function sendText(body: string) {
    if (!body.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: body.trim() }) });
      const data = await res.json();
      if (!res.ok) return setError(data.error || 'Failed to send message');
      addMessage(data.message);
    } catch {
      setError('Network error');
    } finally {
      setSending(false);
    }
  }

  async function sendAttachment(kind: UploadKind, file: File | Blob, filename: string, caption?: string) {
    setSending(true);
    setError(null);
    try {
      const form = new FormData();
      form.append(kind, file, filename);
      if (caption?.trim()) form.append('body', caption.trim());
      const res = await fetch(`${base}/upload`, { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) return setError(data.error || 'Failed to send attachment');
      addMessage(data.message);
    } catch {
      setError('Network error');
    } finally {
      setSending(false);
    }
  }

  return (
    <BusinessTeamShell currentUser={currentUser} chatProjectSlug={client.projectSlug} hideChat>
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
          <Link href="/business/team/clients" style={backLink}>
            ← Clients
          </Link>
          <Link href={`/business/team/clients/${client.id}`} style={backLink}>
            {client.companyName} desk →
          </Link>
        </div>
        <section style={panel}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
            <button type="button" onClick={() => pickLane('client')} style={laneTab(lane === 'client', '#4F46E5')} aria-pressed={lane === 'client'} title={`You and ${client.contactName}. Developers cannot see this.`}>
              Client
              {clientUnread > 0 && <span style={laneBadge}>{clientUnread}</span>}
              {awaitingReply && clientUnread === 0 && (
                <span style={{ ...laneBadge, background: '#F59E0B' }} title="The client is waiting for your reply">
                  !
                </span>
              )}
            </button>
            <button type="button" onClick={() => pickLane('devs')} style={laneTab(lane === 'devs', '#0F766E')} aria-pressed={lane === 'devs'} title="You and the developers. The client cannot see this.">
              Developers
              {devUnread > 0 && <span style={laneBadge}>{devUnread}</span>}
            </button>
          </div>
          <div style={{ display: lane === 'client' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <ClientChatMessageList messages={messages} mentionCandidates={[]} compact />
            </div>
            {error && <p style={{ color: COLORS.danger, fontSize: 13, margin: '0 16px 6px' }}>{error}</p>}
            <ClientChatComposer mentionCandidates={[]} sending={sending} compact onSendText={sendText} onSendAttachment={sendAttachment} />
          </div>
          <div style={{ display: lane === 'devs' ? 'flex' : 'none', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <BdChatPanel slug={client.projectSlug} height="calc(100vh - 190px - 52px)" visible={lane === 'devs'} onUnread={(c) => setDevUnread((u) => u + c)} placeholder="Message the developers…" />
          </div>
        </section>
      </div>
    </BusinessTeamShell>
  );
}

const backLink: CSSProperties = { color: COLORS.primary, fontSize: 13, fontWeight: 600, textDecoration: 'none' };
const panel: CSSProperties = { marginTop: 10, background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 20, overflow: 'hidden', display: 'flex', flexDirection: 'column', height: 'calc(100vh - 190px)', minHeight: 420 };
const laneTab = (on: boolean, accent: string): CSSProperties => ({ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '14px 16px', border: 'none', borderBottom: `3px solid ${on ? accent : 'transparent'}`, background: on ? '#fff' : '#FAFAFE', color: on ? accent : '#6B6890', cursor: 'pointer', font: 'inherit', fontSize: 15, fontWeight: 700 });
const laneBadge: CSSProperties = { position: 'absolute', top: 12, right: 14, minWidth: 20, height: 20, borderRadius: 10, background: '#DC2626', color: '#fff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 5px' };
