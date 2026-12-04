import { summarizeTasks } from '@/lib/sprints';
import type { GetServerSideProps } from 'next';
import type { CSSProperties, FormEvent } from 'react';
import { useRef, useState } from 'react';
import { AttachmentKind } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireClient } from '@/lib/auth';
import { PROGRESS_COLORS, type ClientProgress } from '@/lib/concernTypes';
import { serializeConcern } from '@/lib/clientDesk';
import { AURA_COLORS, CLIENT_COLORS } from '@/lib/theme';
import { formatFileSize, iconForKind, kindForFile } from '@/lib/attachments';
import BusinessShell from '@/components/BusinessShell';
import { pasteFilesHandler, usePasteFiles } from '@/hooks/usePasteFiles';
import { useFormatDate } from '@/hooks/useCalendarMode';

type ConcernAttachment = {
  id: string;
  kind: AttachmentKind;
  url: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  caption: string | null;
};

type Concern = {
  id: string;
  name: string;
  description: string;
  progress: ClientProgress;
  resolution: string | null;
  editable: boolean;
  priority: string;
  createdAt: string;
  projectName?: string;
  attachments: ConcernAttachment[];
};

type ProjectOption = { id: string; name: string };

type Hero = {
  projectName: string;
  total: number;
  done: number;
  sprint: { name: string; endDate: string; daysLeft: number; items: number; itemsDone: number } | null;
};

type Props = {
  hero: Hero | null;
  contactName: string;
  companyName: string;
  companyLogoUrl: string | null;
  isAdminPreview: boolean;
  projects: ProjectOption[];
  defaultProjectId: string;
  concerns: Concern[];
};

async function loadHero(projectId: string): Promise<Hero | null> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      tasks: { where: { parentTaskId: null }, select: { status: true } },
      sprints: { where: { status: 'ACTIVE' }, take: 1, include: { tasks: { where: { parentTaskId: null }, select: { status: true } } } },
    },
  });
  if (!project) return null;
  const sprint = project.sprints[0];
  const daysLeft = sprint ? Math.max(0, Math.ceil((sprint.endDate.getTime() - Date.now()) / 86_400_000)) : 0;
  return {
    projectName: project.name,
    total: project.tasks.length,
    done: project.tasks.filter((t) => t.status === 'COMPLETED').length,
    sprint: sprint
      ? { name: sprint.name, endDate: sprint.endDate.toISOString(), daysLeft, items: sprint.tasks.length, itemsDone: summarizeTasks(sprint.tasks, sprint.endStage).completed }
      : null,
  };
}

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const session = await requireClient(context);
  if ('redirect' in session) return session;

  const profile = await prisma.clientProfile.findUnique({
    where: { userId: session.user.id },
    include: { project: true },
  });

  if (profile) {
    const concerns = await prisma.clientConcern.findMany({
      where: { clientUserId: session.user.id },
      orderBy: { createdAt: 'desc' },
      include: { attachments: true, task: { select: { status: true } } },
    });
    return {
      props: {
        hero: await loadHero(profile.projectId),
        contactName: session.user.name,
        companyName: profile.companyName,
        companyLogoUrl: profile.logoUrl ?? null,
        isAdminPreview: false,
        projects: [],
        defaultProjectId: profile.projectId,
        concerns: concerns.map((c) => serializeConcern(c)),
      },
    };
  }

  // Admin with no business profile of their own — a preview of the portal. Only concerns
  // admin personally raised while testing are shown; other clients' concerns stay private.
  const [projects, concerns] = await Promise.all([
    prisma.project.findMany({ orderBy: { name: 'asc' } }),
    prisma.clientConcern.findMany({
      where: { clientUserId: session.user.id },
      orderBy: { createdAt: 'desc' },
      include: { project: true, attachments: true, task: { select: { status: true } } },
    }),
  ]);

  return {
    props: {
      hero: projects[0] ? await loadHero(projects[0].id) : null,
      contactName: session.user.name,
      companyName: 'Admin Preview',
      companyLogoUrl: null,
      isAdminPreview: true,
      projects: projects.map((p) => ({ id: p.id, name: p.name })),
      defaultProjectId: projects[0]?.id ?? '',
      concerns: concerns.map((c) => serializeConcern({ ...c, projectName: c.project.name })),
    },
  };
};

const URGENCY_OPTIONS = [
  { value: 'LOW', label: 'Low' },
  { value: 'NORMAL', label: 'Medium' },
  { value: 'HIGH', label: 'High' },
];

const PRIORITY_TO_URGENCY: Record<string, string> = {
  LOW: 'LOW',
  NORMAL: 'NORMAL',
  URGENT: 'HIGH',
};

type PendingAttachment = {
  file: File;
  kind: 'image' | 'video' | 'audio' | 'file' | 'voice';
  label: string;
  description: string;
};

export default function BusinessHome({ hero,
  contactName,
  companyName,
  companyLogoUrl,
  isAdminPreview,
  projects,
  defaultProjectId,
  concerns: initialConcerns,
}: Props) {
  const fmt = useFormatDate();
  const [concerns, setConcerns] = useState(initialConcerns);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSubject, setEditSubject] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editUrgency, setEditUrgency] = useState('NORMAL');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [urgency, setUrgency] = useState('NORMAL');
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  function addFiles(fileList: FileList | File[] | null) {
    if (!fileList) return;
    // Snapshot the files before touching the input's value — resetting `.value` clears
    // the live FileList in place, so reading it lazily inside setState would see nothing.
    const files = Array.from(fileList).map((file) => ({ file, kind: kindForFile(file), label: file.name, description: '' }));
    if (fileInputRef.current) fileInputRef.current.value = '';
    setPending((prev) => [...prev, ...files]);
  }

  // Ctrl+V in the concern form attaches a pasted screenshot or copied file to the concern.
  const { prefer: preferConcernForm } = usePasteFiles((files) => addFiles(files));

  function removePending(index: number) {
    setPending((prev) => prev.filter((_, i) => i !== index));
  }

  function setPendingDescription(index: number, description: string) {
    setPending((prev) => prev.map((item, i) => (i === index ? { ...item, description } : item)));
  }

  async function toggleRecording() {
    if (isRecording) {
      recorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => chunksRef.current.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], `voice-note-${Date.now()}.webm`, { type: 'audio/webm' });
        setPending((prev) => [...prev, { file, kind: 'voice', label: 'Voice note', description: '' }]);
      };
      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setError('Could not access your microphone.');
    }
  }

  async function uploadPendingAttachment(taskId: string, item: PendingAttachment) {
    const form = new FormData();
    form.append(item.kind, item.file, item.file.name);
    if (item.description.trim()) form.append('caption', item.description.trim());
    const res = await fetch(`/api/business/concerns/${taskId}/attachments`, { method: 'POST', body: form });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Failed to upload ${item.label}`);
    }
    return res.json();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(false);
    try {
      const res = await fetch('/api/business/concerns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: subject.trim(),
          description: description.trim(),
          urgency,
          ...(isAdminPreview ? { projectId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to send your concern');
        return;
      }

      let attachments: ConcernAttachment[] = [];
      if (pending.length > 0) {
        const results = await Promise.allSettled(pending.map((item) => uploadPendingAttachment(data.concern.id, item)));
        attachments = results
          .filter((r): r is PromiseFulfilledResult<{ attachment: ConcernAttachment }> => r.status === 'fulfilled')
          .map((r) => r.value.attachment);
        const failures = results
          .map((r, i) => (r.status === 'rejected' ? `${pending[i].label}: ${(r.reason as Error).message}` : null))
          .filter((m): m is string => m !== null);
        if (failures.length > 0) {
          setError(`Sent, but some attachments failed — ${failures.join('; ')}`);
        }
      }

      setConcerns((prev) => [{ ...data.concern, attachments }, ...prev]);
      setSubject('');
      setDescription('');
      setUrgency('NORMAL');
      setPending([]);
      setSuccess(true);
    } catch {
      setError('Network error');
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(c: Concern) {
    setEditingId(c.id);
    setEditSubject(c.name);
    setEditDescription(c.description);
    setEditUrgency(PRIORITY_TO_URGENCY[c.priority] ?? 'NORMAL');
    setEditError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditError(null);
  }

  async function saveEdit(id: string) {
    if (!editSubject.trim() || !editDescription.trim()) {
      setEditError('Subject and description are required');
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/business/concerns/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: editSubject.trim(),
          description: editDescription.trim(),
          urgency: editUrgency,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditError(data.error || 'Failed to save changes');
        return;
      }
      setConcerns((prev) => prev.map((c) => (c.id === id ? { ...c, ...data.concern } : c)));
      setEditingId(null);
    } catch {
      setEditError('Network error');
    } finally {
      setEditSaving(false);
    }
  }

  return (
    <BusinessShell companyName={companyName} contactName={contactName} companyLogoUrl={companyLogoUrl}>
      {hero && (
        <section style={heroStyle}>
          <div style={{ position: 'relative', width: 120, height: 120, flexShrink: 0 }}>
            <svg width={120} height={120} viewBox="0 0 120 120">
              <circle cx={60} cy={60} r={50} fill="none" stroke="#2e2a52" strokeWidth={12} />
              <circle cx={60} cy={60} r={50} fill="none" stroke={AURA_COLORS.mint} strokeWidth={12} strokeLinecap="round" strokeDasharray={`${(hero.total ? hero.done / hero.total : 0) * 314} 314`} transform="rotate(-90 60 60)" />
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center', color: '#fff' }}>
              <div>
                <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: 24, color: AURA_COLORS.mint }}>{hero.total ? Math.round((hero.done / hero.total) * 100) : 0}%</div>
                <div style={{ fontSize: 10 }}>{hero.done} of {hero.total} done</div>
              </div>
            </div>
          </div>
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', color: '#9d93ff' }}>YOUR PROJECT</div>
            <h1 style={{ fontSize: 32, margin: '4px 0 8px', color: '#fff' }}>{hero.projectName}</h1>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: '#e3e1f5' }}>
              Hi {contactName.split(' ')[0]}.{' '}
              {hero.sprint ? `${hero.sprint.name} is ${hero.sprint.itemsDone} of ${hero.sprint.items} items in.` : 'No sprint is running right now.'}{' '}
              {isAdminPreview ? 'You are previewing the portal as an admin.' : 'Raise a concern below and our team will pick it up.'}
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, flex: '0 1 300px' }}>
            <HeroStat label="Current sprint" value={hero.sprint?.name ?? '-'} note={hero.sprint ? `ends ${fmt(hero.sprint.endDate)}` : 'none active'} />
            <HeroStat label="Days left" value={hero.sprint ? String(hero.sprint.daysLeft) : '-'} accent />
            <HeroStat label="Open concerns" value={String(concerns.filter((c) => c.progress.tone !== 'done' && c.progress.tone !== 'closed').length)} />
            <HeroStat label="Your concerns" value={String(concerns.length)} note="all time" />
          </div>
        </section>
      )}
      <section style={cardStyle}>
        <h2 style={h2Style}>Raise a new concern</h2>
        {error && (
          <p style={{ color: '#B91C1C', background: '#FEE2E2', padding: '8px 12px', borderRadius: 6, fontSize: 13 }}>
            {error}
          </p>
        )}
        {success && (
          <p style={{ color: AURA_COLORS.ink, background: '#E3F9EF', border: `1px solid ${AURA_COLORS.mint}`, padding: '8px 12px', borderRadius: 6, fontSize: 13 }}>
            Thanks — we&rsquo;ve logged it and someone will follow up.
          </p>
        )}
        <form onSubmit={submit} onPointerDownCapture={preferConcernForm} onFocusCapture={preferConcernForm} style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
          {isAdminPreview && (
            <label style={labelStyle}>
              Project
              <select style={inputStyle} value={projectId} onChange={(e) => setProjectId(e.target.value)} title="Choose which project this concern is about">
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label style={labelStyle}>
            Subject
            <input
              style={inputStyle}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="What's this about?"
              required
            />
          </label>
          <label style={labelStyle}>
            Tell us more
            <textarea
              style={{ ...inputStyle, minHeight: 100 }}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Whatever context helps us understand it — no need to be technical. You can press Ctrl+V to paste a screenshot."
              onPaste={pasteFilesHandler((files) => addFiles(files))}
              required
            />
          </label>
          <label style={labelStyle}>
            How urgent is this?
            <select style={inputStyle} value={urgency} onChange={(e) => setUrgency(e.target.value)} title="Choose how urgent this concern is">
              {URGENCY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <div
            style={{ ...labelStyle, ...dropzoneStyle, ...(dragOver ? dropzoneActiveStyle : {}) }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              addFiles(e.dataTransfer.files);
            }}
          >
            Attach files or record a voice note (screenshots, documents, videos — any file works). Press Ctrl+V to paste a screenshot.
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" style={secondaryButtonStyle} onClick={() => fileInputRef.current?.click()} title="Attach files to this concern">
                + Add files
              </button>
              <button
                type="button"
                style={{ ...secondaryButtonStyle, color: isRecording ? '#B91C1C' : CLIENT_COLORS.primary }}
                onClick={toggleRecording}
                title={isRecording ? 'Stop recording' : 'Record a voice note'}
              >
                {isRecording ? '⏹️ Stop recording' : '🎙️ Record voice note'}
              </button>
              <input ref={fileInputRef} type="file" accept="*/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
            </div>
            {pending.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                {pending.map((item, i) => (
                  <div key={`${item.label}-${i}`} style={pendingCardStyle}>
                    <div style={fileRowStyle}>
                      <span>{iconForKind(item.kind)}</span>
                      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.label}
                      </span>
                      <span style={{ color: '#94b2c4', fontSize: 12 }}>{formatFileSize(item.file.size)}</span>
                      <button type="button" style={removeButtonStyle} onClick={() => removePending(i)} title={`Remove ${item.label}`}>
                        ×
                      </button>
                    </div>
                    <input
                      style={pendingDescriptionInputStyle}
                      value={item.description}
                      onChange={(e) => setPendingDescription(i, e.target.value)}
                      placeholder="Add a description for this file (optional)"
                    />
                  </div>
                ))}
                <button type="button" style={addMoreButtonStyle} onClick={() => fileInputRef.current?.click()} title="Attach another file">
                  + Add file
                </button>
              </div>
            )}
          </div>

          <div>
            <button type="submit" style={buttonStyle} disabled={submitting || (isAdminPreview && !projectId)} title="Send this concern to our team">
              {submitting ? 'Sending…' : 'Send to our team'}
            </button>
          </div>
        </form>
      </section>

      <section style={{ marginTop: 28 }}>
        <h2 style={h2Style}>{isAdminPreview ? 'Your test concerns' : 'Your concerns'}</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
          {concerns.map((c) =>
            editingId === c.id ? (
              <div key={c.id} style={cardStyle}>
                {editError && (
                  <p style={{ color: '#B91C1C', background: '#FEE2E2', padding: '8px 12px', borderRadius: 6, fontSize: 13 }}>
                    {editError}
                  </p>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <label style={labelStyle}>
                    Subject
                    <input style={inputStyle} value={editSubject} onChange={(e) => setEditSubject(e.target.value)} />
                  </label>
                  <label style={labelStyle}>
                    Tell us more
                    <textarea
                      style={{ ...inputStyle, minHeight: 100 }}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                    />
                  </label>
                  <label style={labelStyle}>
                    How urgent is this?
                    <select style={inputStyle} value={editUrgency} onChange={(e) => setEditUrgency(e.target.value)} title="Choose how urgent this concern is">
                      {URGENCY_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" style={buttonStyle} disabled={editSaving} onClick={() => saveEdit(c.id)} title="Save changes to this concern">
                      {editSaving ? 'Saving…' : 'Save changes'}
                    </button>
                    <button type="button" style={secondaryButtonStyle} disabled={editSaving} onClick={cancelEdit} title="Cancel editing">
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div key={c.id} style={cardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                  <strong style={{ color: CLIENT_COLORS.ink }}>{c.name}</strong>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ ...statusBadgeStyle, background: PROGRESS_COLORS[c.progress.tone].bg, color: PROGRESS_COLORS[c.progress.tone].fg }}>{c.progress.label}</span>
                    {c.editable && (
                      <button type="button" style={editLinkStyle} onClick={() => startEdit(c)} title={`Edit "${c.name}"`}>
                        Edit
                      </button>
                    )}
                  </div>
                </div>
                {c.projectName && <div style={{ fontSize: 11, color: '#94b2c4' }}>{c.projectName}</div>}
                <p style={{ color: CLIENT_COLORS.muted, fontSize: 13, whiteSpace: 'pre-wrap', margin: '6px 0 4px' }}>{c.description}</p>
                {c.resolution && (
                  <p style={{ fontSize: 13, margin: '6px 0 4px', padding: '8px 10px', borderRadius: 8, background: '#F3F4F6', color: CLIENT_COLORS.ink, whiteSpace: 'pre-wrap' }}>
                    <b>From our team:</b> {c.resolution}
                  </p>
                )}
                {c.attachments.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                    {c.attachments.map((a) => (
                      <div key={a.id}>
                        {a.kind === 'IMAGE' && (
                          <a href={a.url} target="_blank" rel="noreferrer" title={`View full-size image: ${a.filename}`}>
                            <img src={a.url} alt={a.filename} style={{ maxWidth: 200, borderRadius: 6, display: 'block' }} />
                          </a>
                        )}
                        {a.kind === 'VIDEO' && <video controls src={a.url} style={{ maxWidth: 260, borderRadius: 6 }} />}
                        {(a.kind === 'AUDIO' || a.kind === 'VOICE') && <audio controls src={a.url} style={{ height: 32 }} />}
                        {a.kind === 'FILE' && (
                          <a href={a.url} style={attachmentLinkStyle} title={`Download ${a.filename}`}>
                            {iconForKind(a.kind)} {a.filename} <span style={{ color: '#94b2c4' }}>({formatFileSize(a.sizeBytes)})</span>
                          </a>
                        )}
                        {a.caption && <div style={{ fontSize: 12, color: CLIENT_COLORS.muted, marginTop: 2 }}>{a.caption}</div>}
                      </div>
                    ))}
                  </div>
                )}
                <span style={{ fontSize: 12, color: '#94b2c4' }}>
                  Sent {fmt(c.createdAt)}
                </span>
              </div>
            )
          )}
          {concerns.length === 0 && <p style={{ color: '#94b2c4', fontSize: 13 }}>Nothing sent yet.</p>}
        </div>
      </section>
    </BusinessShell>
  );
}

function HeroStat({ label, value, note, accent }: { label: string; value: string; note?: string; accent?: boolean }) {
  return (
    <div style={{ borderRadius: 14, padding: '10px 12px', background: accent ? CLIENT_COLORS.primary : '#1f1d3a', border: `1px solid ${accent ? CLIENT_COLORS.primary : '#2e2a52'}`, color: '#fff' }}>
      <div style={{ fontSize: 10, color: accent ? '#e3e1f5' : '#9d93ff' }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 700, fontSize: 20 }}>{value}</div>
      {note && <div style={{ fontSize: 10, color: '#c9c5ee' }}>{note}</div>}
    </div>
  );
}

const heroStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 28, flexWrap: 'wrap', background: AURA_COLORS.ink, borderRadius: 28, padding: 28, marginBottom: 4 };

const cardStyle: CSSProperties = {
  marginTop: 16,
  padding: 22,
  background: '#fff',
  border: `1px solid ${CLIENT_COLORS.border}`,
  borderRadius: 20,
};

const h2Style: CSSProperties = { fontSize: 15, color: CLIENT_COLORS.ink, margin: 0 };

const labelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#375a70' };

const inputStyle: CSSProperties = {
  padding: '12px 14px',
  borderRadius: 12,
  border: `1px solid ${CLIENT_COLORS.border}`,
  font: 'inherit',
};

const buttonStyle: CSSProperties = {
  padding: '10px 16px',
  borderRadius: 999,
  border: 'none',
  background: CLIENT_COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
  fontWeight: 700,
};

const secondaryButtonStyle: CSSProperties = {
  padding: '8px 16px',
  borderRadius: 999,
  border: `1px solid ${CLIENT_COLORS.border}`,
  background: '#fff',
  color: CLIENT_COLORS.primary,
  cursor: 'pointer',
  fontSize: 13,
};

const editLinkStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  color: CLIENT_COLORS.primary,
  cursor: 'pointer',
  fontSize: 12,
  fontWeight: 600,
  padding: 0,
};

const statusBadgeStyle: CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  padding: '2px 8px',
  borderRadius: 10,
  background: CLIENT_COLORS.bg,
  color: CLIENT_COLORS.primaryDark,
  border: `1px solid ${CLIENT_COLORS.border}`,
  whiteSpace: 'nowrap',
};

const dropzoneStyle: CSSProperties = {
  padding: 12,
  borderRadius: 10,
  border: `2px dashed ${CLIENT_COLORS.border}`,
  transition: 'border-color 0.15s, background 0.15s',
};

const dropzoneActiveStyle: CSSProperties = {
  borderColor: CLIENT_COLORS.primary,
  background: CLIENT_COLORS.bg,
};

const addMoreButtonStyle: CSSProperties = {
  alignSelf: 'flex-start',
  padding: '6px 10px',
  borderRadius: 6,
  border: `1px dashed ${CLIENT_COLORS.border}`,
  background: 'none',
  color: CLIENT_COLORS.primary,
  cursor: 'pointer',
  fontSize: 12,
};

const pendingCardStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
};

const fileRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '6px 10px',
  border: `1px solid ${CLIENT_COLORS.border}`,
  borderRadius: 6,
  background: CLIENT_COLORS.bg,
  fontSize: 13,
};

const pendingDescriptionInputStyle: CSSProperties = {
  padding: '6px 10px',
  borderRadius: 6,
  border: `1px solid ${CLIENT_COLORS.border}`,
  fontSize: 12,
  font: 'inherit',
};

const removeButtonStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  color: '#B91C1C',
  cursor: 'pointer',
  fontSize: 16,
  lineHeight: 1,
  padding: '0 4px',
};

const attachmentLinkStyle: CSSProperties = {
  fontSize: 13,
  color: CLIENT_COLORS.ink,
  textDecoration: 'none',
};
