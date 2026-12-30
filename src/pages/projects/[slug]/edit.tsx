import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { prisma } from '@/lib/prisma';
import { requireUser } from '@/lib/auth';
import { COLORS } from '@/lib/theme';
import AppShell from '@/components/AppShell';
import DateInput from '@/components/DateInput';

type Props = {
  currentUser: { name: string; role: string };
  project: { slug: string; name: string; clientName: string; description: string; startDate: string; endDate: string };
  /** Every other project; \`linked\` ones share tickets with this one. */
  others: { id: string; name: string; linked: boolean }[];
};

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireUser(context);
  if ('redirect' in session) return session;
  const slug = context.params?.slug;
  if (typeof slug !== 'string') return { notFound: true };
  if (session.user.role !== 'ADMIN') return { redirect: { destination: `/projects/${slug}`, permanent: false } };

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return { notFound: true };

  const others = await prisma.project.findMany({ where: { id: { not: project.id } }, orderBy: { name: 'asc' }, select: { id: true, name: true, linkGroup: true } });

  return {
    props: {
      others: others.map((o) => ({ id: o.id, name: o.name, linked: Boolean(project.linkGroup) && o.linkGroup === project.linkGroup })),
      currentUser: { name: session.user.name, role: session.user.role },
      project: {
        slug: project.slug,
        name: project.name,
        clientName: project.clientName,
        description: project.description ?? '',
        startDate: project.startDate ? project.startDate.toISOString().slice(0, 10) : '',
        endDate: project.endDate ? project.endDate.toISOString().slice(0, 10) : '',
      },
    },
  };
};

export default function EditProject({ currentUser, project, others }: Props) {
  const [linkedIds, setLinkedIds] = useState(others.filter((o) => o.linked).map((o) => o.id));
  const [savingLinks, setSavingLinks] = useState(false);
  const [linkMessage, setLinkMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function saveLinks() {
    setSavingLinks(true);
    setLinkMessage(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}/links`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectIds: linkedIds }),
      });
      const data = await res.json().catch(() => ({}));
      setLinkMessage(res.ok ? { ok: true, text: 'Linked projects saved' } : { ok: false, text: data.error || 'Failed to save linked projects' });
    } catch {
      setLinkMessage({ ok: false, text: 'Network error' });
    } finally {
      setSavingLinks(false);
    }
  }

  const router = useRouter();
  const [name, setName] = useState(project.name);
  const [clientName, setClientName] = useState(project.clientName);
  const [description, setDescription] = useState(project.description);
  const [startDate, setStartDate] = useState(project.startDate);
  const [endDate, setEndDate] = useState(project.endDate);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (endDate < startDate) {
      setError('End date must be on or after the start date');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${project.slug}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, clientName, description, startDate, endDate }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to save project');
        return;
      }
      router.push(`/projects/${project.slug}`);
    } catch {
      setError('Network error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell currentUser={currentUser} project={{ slug: project.slug, name: project.name }}>
      <Link href={`/projects/${project.slug}`} style={{ color: COLORS.primaryDark, fontSize: 13 }} title="Back to the project">
        ← {project.name}
      </Link>
      <h1 style={{ color: COLORS.ink, marginTop: 4 }}>Edit project</h1>
      <div style={{ maxWidth: 900 }}>
        {error && <p style={{ color: COLORS.danger, background: COLORS.dangerBg, padding: '8px 12px', borderRadius: 4 }}>{error}</p>}
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label style={labelStyle}>
            Project / session name
            <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label style={labelStyle}>
            Client name
            <input style={inputStyle} value={clientName} onChange={(e) => setClientName(e.target.value)} required />
          </label>
          <div style={{ display: 'flex', gap: 12 }}>
            <label style={{ ...labelStyle, flex: 1 }}>
              Start date
              <DateInput style={inputStyle} value={startDate} onChange={setStartDate} required />
            </label>
            <label style={{ ...labelStyle, flex: 1 }}>
              End date
              <DateInput style={inputStyle} value={endDate} min={startDate || undefined} onChange={setEndDate} required />
            </label>
          </div>
          <label style={labelStyle}>
            Description (optional)
            <textarea style={{ ...inputStyle, minHeight: 80 }} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" style={buttonStyle} disabled={saving}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            <Link href={`/projects/${project.slug}`} style={{ ...buttonStyle, background: '#fff', color: COLORS.ink, border: `1px solid ${COLORS.border}`, textDecoration: 'none' }}>
              Cancel
            </Link>
          </div>
        </form>

        {others.length > 0 && (
          <section style={{ marginTop: 32, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
            <h2 style={{ color: COLORS.ink, fontSize: 16, margin: 0 }}>Linked projects</h2>
            <p style={{ color: '#888', margin: 0 }}>
              Link the projects that build the same product, such as its web app and mobile app. A ticket can then be put on both, with separate progress in each.
              Unlinking stops new sharing; tickets already shared stay connected.
            </p>
            {others.map((o) => (
              <label key={o.id} style={{ display: 'flex', alignItems: 'center', gap: 8, color: COLORS.ink }}>
                <input type="checkbox" checked={linkedIds.includes(o.id)} onChange={(e) => setLinkedIds((prev) => (e.target.checked ? [...prev, o.id] : prev.filter((x) => x !== o.id)))} />
                {o.name}
              </label>
            ))}
            {linkMessage && <p style={{ margin: 0, color: linkMessage.ok ? '#12805A' : COLORS.danger }} role="status">{linkMessage.text}</p>}
            <div>
              <button type="button" style={buttonStyle} disabled={savingLinks} onClick={saveLinks}>
                {savingLinks ? 'Saving…' : 'Save linked projects'}
              </button>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}

const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#444' };
const inputStyle: CSSProperties = { padding: '8px 10px', borderRadius: 6, border: `1px solid ${COLORS.border}`, font: 'inherit' };
const buttonStyle: CSSProperties = { padding: '10px 18px', borderRadius: 8, border: 'none', background: COLORS.primary, color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 14, display: 'inline-block' };
