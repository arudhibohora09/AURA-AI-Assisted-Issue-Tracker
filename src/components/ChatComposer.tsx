import type { CSSProperties } from 'react';
import { useRef, useState } from 'react';
import { COLORS } from '@/lib/theme';
import type { ChatMember } from '@/hooks/useProjectChat';

type Props = {
  members: ChatMember[];
  sending: boolean;
  compact?: boolean;
  placeholder?: string;
  onSendText: (body: string) => void;
  onSendAttachment: (kind: 'image' | 'file' | 'voice', file: File | Blob, filename: string, caption?: string) => void;
};

export default function ChatComposer({ members, sending, compact, placeholder, onSendText, onSendAttachment }: Props) {
  const [draft, setDraft] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStart, setMentionStart] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const mentionMatches =
    mentionQuery !== null
      ? members.filter((m) => m.name.toLowerCase().startsWith(mentionQuery.toLowerCase())).slice(0, 6)
      : [];

  function handleDraftChange(value: string, cursor: number) {
    setDraft(value);
    const uptoCursor = value.slice(0, cursor);
    const atIndex = uptoCursor.lastIndexOf('@');
    if (atIndex === -1) {
      setMentionQuery(null);
      return;
    }
    const candidate = uptoCursor.slice(atIndex + 1);
    if (/^[\w ]*$/.test(candidate) && candidate.length <= 30 && !candidate.includes('  ')) {
      setMentionQuery(candidate);
      setMentionStart(atIndex);
    } else {
      setMentionQuery(null);
    }
  }

  function pickMention(name: string) {
    const before = draft.slice(0, mentionStart);
    const after = draft.slice(mentionStart + 1 + (mentionQuery?.length ?? 0));
    const next = `${before}@${name} ${after}`;
    setDraft(next);
    setMentionQuery(null);
    textareaRef.current?.focus();
  }

  function submit() {
    if (!draft.trim() || sending) return;
    onSendText(draft.trim());
    setDraft('');
    setMentionQuery(null);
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
        onSendAttachment('voice', blob, 'voice-note.webm');
      };
      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      // microphone permission denied or unavailable — silently no-op
    }
  }

  return (
    <div style={{ position: 'relative', borderTop: `1px solid ${COLORS.border}` }}>
      {mentionQuery !== null && mentionMatches.length > 0 && (
        <div style={mentionDropdownStyle}>
          {mentionMatches.map((m) => (
            <div key={m.id} style={mentionOptionStyle} onClick={() => pickMention(m.name)} title={`Mention ${m.name}`}>
              @{m.name}
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, padding: compact ? 8 : 12, alignItems: 'flex-end' }}>
        <button type="button" title="Send image" style={iconButtonStyle} onClick={() => imageInputRef.current?.click()}>
          🖼️
        </button>
        <button type="button" title="Send file" style={iconButtonStyle} onClick={() => fileInputRef.current?.click()}>
          📎
        </button>
        <button
          type="button"
          title={isRecording ? 'Stop recording' : 'Record voice note'}
          style={{ ...iconButtonStyle, color: isRecording ? COLORS.danger : undefined }}
          onClick={toggleRecording}
        >
          {isRecording ? '⏹️' : '🎙️'}
        </button>
        <textarea
          ref={textareaRef}
          style={inputStyle}
          value={draft}
          rows={1}
          placeholder={placeholder ?? (compact ? 'Message… use @Name' : 'Message the project… use @Name to mention someone')}
          onChange={(e) => handleDraftChange(e.target.value, e.target.selectionStart)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button type="button" style={sendButtonStyle} disabled={sending} onClick={submit} title="Send message">
          {sending ? 'Sending…' : 'Send'}
        </button>
      </div>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onSendAttachment('image', file, file.name, draft);
          e.target.value = '';
          setDraft('');
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onSendAttachment('file', file, file.name, draft);
          e.target.value = '';
          setDraft('');
        }}
      />
    </div>
  );
}

const inputStyle: CSSProperties = {
  flex: 1,
  padding: '9px 12px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  font: 'inherit',
  resize: 'none',
  maxHeight: 100,
};

const sendButtonStyle: CSSProperties = {
  padding: '9px 16px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
};

const iconButtonStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  cursor: 'pointer',
  fontSize: 16,
  padding: '6px 4px',
};

const mentionDropdownStyle: CSSProperties = {
  position: 'absolute',
  bottom: '100%',
  left: 12,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 6,
  boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
  overflow: 'hidden',
  zIndex: 5,
};

const mentionOptionStyle: CSSProperties = {
  padding: '6px 12px',
  fontSize: 13,
  cursor: 'pointer',
};
