import type { CSSProperties } from 'react';
import { useRef, useState } from 'react';
import { COLORS } from '@/lib/theme';
import { pasteFilesHandler } from '@/hooks/usePasteFiles';

type Props = {
  target: 'user' | 'company';
  /** User id or company-profile id. Omit for the signed-in user. */
  id?: string;
  hasPhoto: boolean;
  label?: string;
  onChange: (url: string | null) => void;
};

export default function PhotoUpload({ target, id, hasPhoto, label = 'photo', onChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('target', target);
      if (id) form.append('id', id);
      form.append('photo', file, file.name);
      const res = await fetch('/api/profile/photo', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Upload failed');
        return;
      }
      onChange(data.url);
    } catch {
      setError('Network error');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const params = new URLSearchParams({ target });
      if (id) params.set('id', id);
      const res = await fetch(`/api/profile/photo?${params}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Could not remove');
        return;
      }
      onChange(null);
    } catch {
      setError('Network error');
    } finally {
      setBusy(false);
    }
  }

  // Click the box and press Ctrl+V to use a copied or snipped picture as the photo.
  const onPaste = pasteFilesHandler((files) => {
    const image = files.find((f) => f.type.startsWith('image/'));
    if (image && !busy) upload(image);
  });

  return (
    <div tabIndex={0} onPaste={onPaste} title="Click here, then press Ctrl+V to paste a picture" style={{ outline: 'none' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" style={buttonStyle} disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? 'Working…' : hasPhoto ? `Change ${label}` : `Upload ${label}`}
        </button>
        {hasPhoto && (
          <button type="button" style={{ ...buttonStyle, color: COLORS.danger, borderColor: COLORS.danger }} disabled={busy} onClick={remove}>
            Remove
          </button>
        )}
      </div>
      <p style={{ color: '#888', fontSize: 11, margin: '6px 0 0' }}>Or click here and press Ctrl+V to paste a picture.</p>
      {error && <p style={{ color: COLORS.danger, fontSize: 12, margin: '6px 0 0' }}>{error}</p>}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload(file);
        }}
      />
    </div>
  );
}

const buttonStyle: CSSProperties = {
  padding: '7px 14px',
  borderRadius: 999,
  border: `1px solid ${COLORS.border}`,
  background: '#fff',
  color: COLORS.ink,
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
};
