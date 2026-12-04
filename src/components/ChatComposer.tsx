import type { CSSProperties, DragEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import { COLORS } from '@/lib/theme';
import { uploadKindForFile, type UploadKind } from '@/lib/chatFiles';
import { formatFileSize } from '@/lib/attachments';
import { pasteFilesHandler, usePasteFiles } from '@/hooks/usePasteFiles';

export type ComposerPerson = { id: string; name: string };

type Props = {
  /** Who can be @mentioned. */
  members: ComposerPerson[];
  sending: boolean;
  compact?: boolean;
  placeholder?: string;
  accent?: string;
  onSendText: (body: string) => void;
  onSendAttachment: (kind: UploadKind, file: File | Blob, filename: string, caption?: string) => void;
};

/**
 * The one message box used by every chat: text with @mentions and links, photos, videos, any file,
 * and voice notes. Files can also be dropped on it. A screenshot pasted with Ctrl+V (into the box, or anywhere on the
 * page while this box was the last thing used) shows a preview first; Enter or Send sends it with the typed caption.
 */
export default function ChatComposer({ members, sending, compact, placeholder, accent = COLORS.primary, onSendText, onSendAttachment }: Props) {
  const [draft, setDraft] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStart, setMentionStart] = useState(0);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [tray, setTray] = useState<{ file: File; url: string | null }[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  function addToTray(files: File[]) {
    setTray((prev) => [...prev, ...files.map((file) => ({ file, url: file.type.startsWith('image/') ? URL.createObjectURL(file) : null }))]);
    textareaRef.current?.focus();
  }

  function removeFromTray(index: number) {
    setTray((prev) => {
      const gone = prev[index];
      if (gone?.url) URL.revokeObjectURL(gone.url);
      return prev.filter((_, i) => i !== index);
    });
  }

  // Only while this box is on screen: a chat panel that is closed must not take a paste meant for the page.
  const { prefer } = usePasteFiles(addToTray, true, () => rootRef.current !== null && rootRef.current.getClientRects().length > 0);

  const mentionMatches = mentionQuery !== null ? members.filter((m) => m.name.toLowerCase().startsWith(mentionQuery.toLowerCase())).slice(0, 6) : [];

  useEffect(() => {
    if (!isRecording) return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  function handleDraftChange(value: string, cursor: number) {
    setDraft(value);
    const atIndex = value.slice(0, cursor).lastIndexOf('@');
    if (atIndex === -1) return setMentionQuery(null);
    const candidate = value.slice(atIndex + 1, cursor);
    if (/^[\w ]*$/.test(candidate) && candidate.length <= 30 && !candidate.includes('  ')) {
      setMentionQuery(candidate);
      setMentionStart(atIndex);
      setMentionIndex(0);
    } else {
      setMentionQuery(null);
    }
  }

  function pickMention(name: string) {
    const before = draft.slice(0, mentionStart);
    const after = draft.slice(mentionStart + 1 + (mentionQuery?.length ?? 0));
    setDraft(`${before}@${name} ${after}`);
    setMentionQuery(null);
    textareaRef.current?.focus();
  }

  function submit() {
    if (sending) return;
    if (tray.length > 0) {
      // Pasted files go out one message each; the typed text rides along as the caption of the first.
      tray.forEach((t, i) => {
        onSendAttachment(uploadKindForFile(t.file), t.file, t.file.name, i === 0 && draft.trim() ? draft.trim() : undefined);
        if (t.url) URL.revokeObjectURL(t.url);
      });
      setTray([]);
      setDraft('');
      setMentionQuery(null);
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      return;
    }
    if (!draft.trim()) return;
    onSendText(draft.trim());
    setDraft('');
    setMentionQuery(null);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  }

  /** Each file goes out as its own message; the typed text rides along with the first one. */
  function sendFiles(list: FileList | File[] | null) {
    const files = list ? Array.from(list) : [];
    files.forEach((file, i) => onSendAttachment(uploadKindForFile(file), file, file.name, i === 0 ? draft : undefined));
    if (files.length > 0) setDraft('');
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
        onSendAttachment('voice', new Blob(chunksRef.current, { type: 'audio/webm' }), `voice-note-${Date.now()}.webm`);
      };
      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      // microphone permission denied or unavailable
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    sendFiles(e.dataTransfer.files);
  }

  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <div
      ref={rootRef}
      style={{ position: 'relative', borderTop: `1px solid ${COLORS.border}`, background: dragging ? '#F5F4FF' : undefined }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onPointerDownCapture={prefer}
      onFocusCapture={prefer}
    >
      {mentionQuery !== null && mentionMatches.length > 0 && (
        <div style={mentionDropdownStyle} role="listbox">
          {mentionMatches.map((m, i) => (
            <div key={m.id} role="option" aria-selected={i === mentionIndex} style={{ ...mentionOptionStyle, background: i === mentionIndex ? '#F3F2FA' : undefined }} onMouseDown={(e) => e.preventDefault()} onClick={() => pickMention(m.name)} title={`Mention ${m.name}`}>
              @{m.name}
            </div>
          ))}
        </div>
      )}
      {tray.length > 0 && (
        <div style={trayStyle}>
          {tray.map((t, i) => (
            <div key={`${t.file.name}-${i}`} style={trayItemStyle}>
              {t.url ? <img src={t.url} alt={t.file.name} style={{ height: 64, maxWidth: 140, objectFit: 'cover', borderRadius: 6, display: 'block' }} /> : <span style={{ fontSize: 26, padding: '0 8px' }}>📎</span>}
              <span style={{ fontSize: 11, color: '#666', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {t.file.name} · {formatFileSize(t.file.size)}
              </span>
              <button type="button" style={trayRemoveStyle} onClick={() => removeFromTray(i)} title={`Remove ${t.file.name}`} aria-label={`Remove ${t.file.name}`}>
                ×
              </button>
            </div>
          ))}
          <span style={{ fontSize: 12, color: '#888', alignSelf: 'center' }}>Add a caption if you like, then press Enter or Send.</span>
        </div>
      )}
      {isRecording && (
        <div style={{ padding: '6px 12px', fontSize: 12, color: COLORS.danger, fontWeight: 700 }}>
          ● Recording {clock}. Press ⏹️ to send.
        </div>
      )}
      <div style={{ display: 'flex', gap: 4, padding: compact ? 8 : 12, alignItems: 'flex-end' }}>
        <button type="button" title="Photo or video" aria-label="Photo or video" style={iconButtonStyle} onClick={() => mediaInputRef.current?.click()}>
          🖼️
        </button>
        <button type="button" title="Attach any file" aria-label="Attach any file" style={iconButtonStyle} onClick={() => fileInputRef.current?.click()}>
          📎
        </button>
        <button type="button" title={isRecording ? 'Stop and send' : 'Record a voice note'} aria-label="Voice note" style={{ ...iconButtonStyle, color: isRecording ? COLORS.danger : undefined }} onClick={toggleRecording}>
          {isRecording ? '⏹️' : '🎙️'}
        </button>
        <textarea
          ref={textareaRef}
          style={inputStyle}
          value={draft}
          rows={1}
          placeholder={tray.length > 0 ? 'Add a caption…' : placeholder ?? (compact ? 'Message… @ to mention' : 'Message… use @Name to mention someone')}
          title="Tip: press Ctrl+V to paste a screenshot or a copied file"
          onPaste={pasteFilesHandler(addToTray)}
          onChange={(e) => {
            handleDraftChange(e.target.value, e.target.selectionStart);
            e.target.style.height = 'auto';
            e.target.style.height = `${Math.min(e.target.scrollHeight, 100)}px`;
          }}
          onKeyDown={(e) => {
            if (mentionQuery !== null && mentionMatches.length > 0) {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                return setMentionIndex((i) => (i + 1) % mentionMatches.length);
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                return setMentionIndex((i) => (i - 1 + mentionMatches.length) % mentionMatches.length);
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                return pickMention(mentionMatches[mentionIndex].name);
              }
              if (e.key === 'Escape') return setMentionQuery(null);
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button type="button" style={{ ...sendButtonStyle, background: accent }} disabled={sending} onClick={submit} title="Send message">
          {sending ? '…' : 'Send'}
        </button>
      </div>
      <input
        ref={mediaInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        onChange={(e) => {
          sendFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          sendFiles(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}

const inputStyle: CSSProperties = { flex: 1, padding: '9px 12px', borderRadius: 10, border: `1px solid ${COLORS.border}`, font: 'inherit', fontSize: 13, resize: 'none', maxHeight: 100, minWidth: 0 };
const sendButtonStyle: CSSProperties = { padding: '9px 16px', borderRadius: 10, border: 'none', color: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: 13 };
const trayStyle: CSSProperties = { display: 'flex', gap: 10, flexWrap: 'wrap', padding: '8px 12px 0' };
const trayItemStyle: CSSProperties = { position: 'relative', display: 'flex', flexDirection: 'column', gap: 4, padding: 6, border: `1px solid ${COLORS.border}`, borderRadius: 8, background: '#fff' };
const trayRemoveStyle: CSSProperties = { position: 'absolute', top: -8, right: -8, width: 20, height: 20, borderRadius: '50%', border: 'none', background: '#444', color: '#fff', cursor: 'pointer', fontSize: 13, lineHeight: '18px', padding: 0 };
const iconButtonStyle: CSSProperties = { border: 'none', background: 'none', cursor: 'pointer', fontSize: 17, padding: '6px 4px' };
const mentionDropdownStyle: CSSProperties = { position: 'absolute', bottom: '100%', left: 12, background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.1)', overflow: 'hidden', zIndex: 5, minWidth: 160 };
const mentionOptionStyle: CSSProperties = { padding: '7px 12px', fontSize: 13, cursor: 'pointer' };
