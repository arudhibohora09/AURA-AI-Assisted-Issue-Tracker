import type { CSSProperties } from 'react';
import { useEffect, useRef } from 'react';
import { COLORS } from '@/lib/theme';

type Props = {
  initialValue?: string;
  onChange: (html: string) => void;
  /** Bump this (e.g. a counter) to force the editor to reload initialValue — used when content is set programmatically (AI generation, opening edit mode) rather than typed. */
  resetKey?: string | number;
  placeholder?: string;
  minHeight?: number;
};

export default function RichTextEditor({ initialValue = '', onChange, resetKey, placeholder, minHeight = 140 }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ref.current) ref.current.innerHTML = initialValue;
    // Only re-sync on an explicit resetKey bump (or mount) — not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  function exec(command: string, value?: string) {
    ref.current?.focus();
    document.execCommand(command, false, value);
    handleInput();
  }

  function handleInput() {
    if (ref.current) onChange(ref.current.innerHTML);
  }

  function insertLink() {
    const url = window.prompt('Link URL (include https://)');
    if (!url) return;
    exec('createLink', url);
  }

  return (
    <div style={{ border: `1px solid ${COLORS.border}`, borderRadius: 6, overflow: 'hidden' }}>
      <div style={toolbarStyle}>
        <ToolButton label="Bold" onClick={() => exec('bold')}>
          <strong>B</strong>
        </ToolButton>
        <ToolButton label="Italic" onClick={() => exec('italic')}>
          <em>I</em>
        </ToolButton>
        <ToolButton label="Underline" onClick={() => exec('underline')}>
          <u>U</u>
        </ToolButton>
        <ToolButton label="Bullet list" onClick={() => exec('insertUnorderedList')}>
          • List
        </ToolButton>
        <ToolButton label="Numbered list" onClick={() => exec('insertOrderedList')}>
          1. List
        </ToolButton>
        <ToolButton label="Insert link" onClick={insertLink}>
          🔗 Link
        </ToolButton>
        <ToolButton label="Clear formatting" onClick={() => exec('removeFormat')}>
          Clear
        </ToolButton>
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onInput={handleInput}
        className="rte-content"
        data-placeholder={placeholder}
        style={{ ...editorStyle, minHeight }}
      />
      <style jsx>{`
        :global(.rte-content:empty:before) {
          content: attr(data-placeholder);
          color: #aaa;
        }
      `}</style>
    </div>
  );
}

function ToolButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      style={toolButtonStyle}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const toolbarStyle: CSSProperties = {
  display: 'flex',
  gap: 2,
  padding: '6px 8px',
  background: '#fafafa',
  borderBottom: `1px solid ${COLORS.border}`,
};

const toolButtonStyle: CSSProperties = {
  border: 'none',
  background: 'none',
  cursor: 'pointer',
  fontSize: 12,
  padding: '4px 8px',
  borderRadius: 4,
  color: COLORS.ink,
};

const editorStyle: CSSProperties = {
  padding: '10px 12px',
  fontSize: 14,
  lineHeight: 1.5,
  outline: 'none',
  overflowY: 'auto',
};
