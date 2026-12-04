import type { CSSProperties } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { COLORS } from '@/lib/theme';
import { fileGroup, fileIcon, formatBytes, type FileGroup, type SharedFile } from '@/lib/chatFiles';
import AttachmentView from '@/components/chat/AttachmentView';
import { usePasteFiles } from '@/hooks/usePasteFiles';

type Props = { projectSlug?: string };

const TABS: { id: 'all' | FileGroup; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'documents', label: 'Documents' },
  { id: 'media', label: 'Photos & videos' },
  { id: 'voice', label: 'Voice notes' },
];

const CATEGORIES = ['General', 'Requirements', 'Design', 'Contracts', 'Reports', 'Meeting notes', 'Other'];

/**
 * A project's files in one place: the documents filed into its library plus everything shared in its
 * conversations. Without a project it lists what I have sent or received.
 */
export default function FilesBrowser({ projectSlug }: Props) {
  const [files, setFiles] = useState<SharedFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'all' | FileGroup>('all');
  const [source, setSource] = useState('all');
  const [query, setQuery] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [category, setCategory] = useState('General');
  const [description, setDescription] = useState('');
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const pickerRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(projectSlug ? `/api/files?project=${encodeURIComponent(projectSlug)}` : '/api/files');
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Could not load files');
      else {
        setError(null);
        setFiles(data.files);
      }
    } catch {
      setError('Network error');
    }
  }, [projectSlug]);

  useEffect(() => {
    load();
  }, [load]);

  async function upload(list: FileList | File[] | null) {
    const picked = list ? Array.from(list) : [];
    if (!projectSlug || picked.length === 0) return;
    setUploading(true);
    setNotice(null);
    try {
      const form = new FormData();
      for (const f of picked) form.append('file', f, f.name);
      form.append('category', category);
      if (description.trim()) form.append('description', description.trim());
      const res = await fetch(`/api/projects/${projectSlug}/documents`, { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setNotice(data.error || 'Upload failed');
      setNotice(`Filed ${data.count} document${data.count === 1 ? '' : 's'}.`);
      setDescription('');
      await load();
    } catch {
      setNotice('Network error');
    } finally {
      setUploading(false);
      if (pickerRef.current) pickerRef.current.value = '';
    }
  }

  async function remove(f: SharedFile) {
    if (!projectSlug || !window.confirm(`Remove "${f.filename}" from the project documents? This cannot be undone.`)) return;
    const res = await fetch(`/api/projects/${projectSlug}/documents/${f.id}`, { method: 'DELETE' });
    if (!res.ok) return setNotice((await res.json().catch(() => ({}))).error || 'Could not remove it');
    await load();
  }

  // Ctrl+V on a project's Files page files a pasted screenshot or copied file as a document (current folder and note).
  usePasteFiles((pasted) => upload(pasted), Boolean(projectSlug));

  const sources = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of files ?? []) counts.set(f.source ?? 'Other', (counts.get(f.source ?? 'Other') ?? 0) + 1);
    return [...counts.entries()];
  }, [files]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (files ?? []).filter(
      (f) =>
        (tab === 'all' || fileGroup(f) === tab) &&
        (source === 'all' || (f.source ?? 'Other') === source) &&
        (!q || f.filename.toLowerCase().includes(q) || f.by.toLowerCase().includes(q) || f.where.toLowerCase().includes(q) || (f.category ?? '').toLowerCase().includes(q) || (f.description ?? '').toLowerCase().includes(q))
    );
  }, [files, tab, source, query]);

  if (error) return <p style={{ color: COLORS.danger }}>{error}</p>;
  if (!files) return <p style={{ color: '#888' }}>Loading files…</p>;

  const media = shown.filter((f) => fileGroup(f) === 'media');
  const rest = shown.filter((f) => fileGroup(f) !== 'media');

  return (
    <div>
      {projectSlug && (
        <div style={uploadBox}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 14, color: COLORS.ink }}>Project documents</strong>
            <span style={{ fontSize: 12, color: '#888', flex: 1 }}>Keep PDFs, specs, contracts and reports with the project for later.</span>
            <button type="button" style={primaryButton} onClick={() => setShowUpload((v) => !v)}>
              {showUpload ? 'Close' : '+ Add documents'}
            </button>
          </div>
          {showUpload && (
            <div style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <label style={fieldLabel}>
                  Folder
                  <select value={category} onChange={(e) => setCategory(e.target.value)} style={fieldInput}>
                    {CATEGORIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label style={{ ...fieldLabel, flex: '1 1 240px' }}>
                  Note (optional)
                  <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this, which version?" style={fieldInput} maxLength={500} />
                </label>
              </div>
              <div
                style={dropZone}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  upload(e.dataTransfer.files);
                }}
              >
                <span style={{ fontSize: 13, color: '#666' }}>{uploading ? 'Uploading…' : 'Drop files here, press Ctrl+V to paste a screenshot, or'}</span>
                <button type="button" style={ghostButton} disabled={uploading} onClick={() => pickerRef.current?.click()}>
                  Choose files
                </button>
              </div>
              <input ref={pickerRef} type="file" multiple hidden onChange={(e) => upload(e.target.files)} />
            </div>
          )}
          {notice && <p style={{ margin: '8px 0 0', fontSize: 13, color: COLORS.primaryDark }}>{notice}</p>}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} style={{ ...tabStyle, ...(tab === t.id ? tabActiveStyle : null) }}>
            {t.label}
          </button>
        ))}
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, person, folder or chat…" style={searchStyle} />
      </div>

      {sources.length > 1 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
          <span style={{ fontSize: 12, color: '#888' }}>From</span>
          <button type="button" onClick={() => setSource('all')} style={{ ...chipStyle, ...(source === 'all' ? chipActiveStyle : null) }}>
            Everywhere {files.length}
          </button>
          {sources.map(([name, count]) => (
            <button key={name} type="button" onClick={() => setSource(name)} style={{ ...chipStyle, ...(source === name ? chipActiveStyle : null) }}>
              {name} {count}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 && <p style={{ color: '#aaa', fontSize: 14 }}>{files.length === 0 ? 'Nothing here yet. Documents you add and files shared in chat appear here.' : 'No files match.'}</p>}

      {media.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12, marginBottom: 18 }}>
          {media.map((f) => (
            <div key={f.id} style={tileStyle}>
              <AttachmentView attachment={f} width={200} />
              <Caption f={f} />
              {f.canDelete && <DeleteLink onClick={() => remove(f)} />}
            </div>
          ))}
        </div>
      )}

      {rest.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rest.map((f) => (
            <div key={f.id} style={rowStyle}>
              {fileGroup(f) === 'voice' ? (
                <div style={{ flex: 1, minWidth: 0 }}>
                  <audio controls preload="metadata" src={f.url} style={{ height: 34, maxWidth: '100%' }} />
                  <Caption f={f} />
                </div>
              ) : (
                <>
                  <span style={{ fontSize: 24 }} aria-hidden="true">
                    {fileIcon(f.filename, f.mimeType)}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {f.filename}
                      {f.category && <span style={folderTag}>{f.category}</span>}
                    </div>
                    {f.description && <div style={{ fontSize: 12, color: '#555', marginTop: 2 }}>{f.description}</div>}
                    <Caption f={f} />
                  </div>
                  {(f.mimeType === 'application/pdf' || f.mimeType.startsWith('text/')) && (
                    <a href={`${f.url}?inline=1`} target="_blank" rel="noreferrer" style={actionLink}>
                      Open
                    </a>
                  )}
                  <a href={f.url} download={f.filename} style={actionLink}>
                    Download
                  </a>
                </>
              )}
              {f.canDelete && <DeleteLink onClick={() => remove(f)} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DeleteLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} style={{ border: 'none', background: 'none', color: COLORS.danger, fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>
      Remove
    </button>
  );
}

function Caption({ f }: { f: SharedFile }) {
  return (
    <div style={{ fontSize: 11, color: '#888', marginTop: 4 }}>
      {f.by} · {f.where} · {formatBytes(f.sizeBytes)} · {new Date(f.createdAt).toLocaleDateString()}
    </div>
  );
}

const tabStyle: CSSProperties = { padding: '6px 12px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', cursor: 'pointer', fontSize: 13 };
const tabActiveStyle: CSSProperties = { background: COLORS.primary, color: '#fff', borderColor: COLORS.primary };
const chipStyle: CSSProperties = { padding: '3px 10px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', cursor: 'pointer', fontSize: 12, color: '#555' };
const chipActiveStyle: CSSProperties = { background: '#F3F2FA', borderColor: COLORS.primary, color: COLORS.primaryDark, fontWeight: 700 };
const searchStyle: CSSProperties = { marginLeft: 'auto', padding: '7px 12px', borderRadius: 8, border: `1px solid ${COLORS.border}`, font: 'inherit', fontSize: 13, minWidth: 240 };
const tileStyle: CSSProperties = { border: `1px solid ${COLORS.border}`, borderRadius: 10, padding: 8, background: '#fff' };
const rowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', border: `1px solid ${COLORS.border}`, borderRadius: 10, background: '#fff' };
const actionLink: CSSProperties = { color: COLORS.primaryDark, fontWeight: 700, fontSize: 12, textDecoration: 'none' };
const folderTag: CSSProperties = { marginLeft: 8, padding: '1px 8px', borderRadius: 999, background: '#F3F2FA', color: COLORS.primaryDark, fontSize: 11, fontWeight: 700 };
const uploadBox: CSSProperties = { border: `1px solid ${COLORS.border}`, borderRadius: 12, background: '#fff', padding: '12px 14px', marginBottom: 16 };
const primaryButton: CSSProperties = { padding: '7px 14px', borderRadius: 999, border: 'none', background: COLORS.primary, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' };
const ghostButton: CSSProperties = { padding: '6px 14px', borderRadius: 999, border: `1px solid ${COLORS.border}`, background: '#fff', color: COLORS.ink, fontWeight: 600, fontSize: 13, cursor: 'pointer' };
const fieldLabel: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#444' };
const fieldInput: CSSProperties = { padding: '8px 10px', borderRadius: 8, border: `1px solid ${COLORS.border}`, font: 'inherit', fontSize: 13, background: '#fff' };
const dropZone: CSSProperties = { marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 18, border: `2px dashed ${COLORS.border}`, borderRadius: 12, background: '#FAFAFE' };
