import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { splitMentions } from '@/lib/mentions';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';

type Message = {
  id: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string;
};

type Props = {
  currentUser: { id: string; name: string; role: string };
  project: { slug: string; name: string };
  members: { id: string; name: string }[];
  initialMessages: Message[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;

  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const [members, messages] = await Promise.all([
    prisma.user.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
    prisma.projectMessage.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: 'asc' },
      take: 100,
      include: { author: true },
    }),
  ]);

  return {
    props: {
      currentUser: { id: session.user.id, name: session.user.name, role: session.user.role },
      project: { slug: project.slug, name: project.name },
      members: members.map((m) => ({ id: m.id, name: m.name })),
      initialMessages: messages.map((m) => ({
        id: m.id,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
        authorId: m.authorId,
        authorName: m.author.name,
      })),
    },
  };
};

const POLL_MS = 4000;

export default function ProjectChat({ currentUser, project, members, initialMessages }: Props) {
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastIdRef = useRef(initialMessages.at(-1)?.id ?? null);

  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/projects/${project.slug}/messages`);
        if (!res.ok) return;
        const data = await res.json();
        setMessages(data.messages);
        lastIdRef.current = data.messages.at(-1)?.id ?? lastIdRef.current;
      } catch {
        // transient poll failure — try again next tick
      }
    }, POLL_MS);
    return () => clearInterval(interval);
  }, [project.slug]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: draft.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to send message');
        return;
      }
      setMessages((prev) => [...prev, data.message]);
      setDraft('');
    } catch {
      setError('Network error');
    } finally {
      setSending(false);
    }
  }

  return (
    <AppShell currentUser={currentUser}>
      <Link href={`/projects/${project.slug}`} style={{ color: COLORS.primaryDark, fontSize: 13 }}>
        ← {project.name}
      </Link>
      <h1 style={{ color: COLORS.ink, marginTop: 4 }}>{project.name} Chat</h1>
      <p style={{ color: '#888', fontSize: 13, marginTop: -8 }}>
        Mention teammates with @Name — try: {members.slice(0, 2).map((m) => `@${m.name}`).join(', ')}
      </p>

      {error && (
        <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>
          {error}
        </p>
      )}

      <div style={panelStyle}>
        <div ref={listRef} style={listStyle}>
          {messages.map((m) => (
            <div key={m.id} style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12, color: '#888' }}>
                <strong style={{ color: COLORS.ink }}>{m.authorName}</strong>
                {'  '}
                {new Date(m.createdAt).toLocaleString()}
              </div>
              <div style={{ fontSize: 14 }}>
                {splitMentions(m.body, members).map((seg, i) =>
                  seg.isMention ? (
                    <span key={i} style={mentionStyle}>
                      {seg.text}
                    </span>
                  ) : (
                    <span key={i}>{seg.text}</span>
                  )
                )}
              </div>
            </div>
          ))}
          {messages.length === 0 && <p style={{ color: '#aaa', fontSize: 13 }}>No messages yet — say hello.</p>}
        </div>
        <form onSubmit={send} style={{ display: 'flex', gap: 8, padding: 12, borderTop: `1px solid ${COLORS.border}` }}>
          <input
            style={inputStyle}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Message the project… use @Name to mention someone"
          />
          <button type="submit" style={sendButtonStyle} disabled={sending}>
            {sending ? 'Sending…' : 'Send'}
          </button>
        </form>
      </div>
    </AppShell>
  );
}

const panelStyle: CSSProperties = {
  marginTop: 12,
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  background: '#fff',
  display: 'flex',
  flexDirection: 'column',
  height: '60vh',
};

const listStyle: CSSProperties = {
  flex: 1,
  overflowY: 'auto',
  padding: 16,
};

const inputStyle: CSSProperties = {
  flex: 1,
  padding: '9px 12px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  font: 'inherit',
};

const sendButtonStyle: CSSProperties = {
  padding: '9px 16px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
};

const mentionStyle: CSSProperties = {
  background: '#FEF3C7',
  color: COLORS.primaryDark,
  borderRadius: 4,
  padding: '0 3px',
  fontWeight: 600,
};
