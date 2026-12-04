import type { ClipboardEvent as ReactClipboardEvent } from 'react';
import { useEffect, useRef } from 'react';
import { filesFromClipboard } from '@/lib/pasteFiles';

/**
 * Ctrl+V for files and screenshots, anywhere on a page.
 *
 * A page or component registers what should happen with pasted files. One document-level listener hands the files
 * to the claim that was used last (clicked or focused), so a page with a chat box and an upload form sends the
 * screenshot to the one the person is working in. A field that handles the paste itself (see `pasteFilesHandler`)
 * goes first, because it stops the event before it reaches the document.
 */

type Claim = { handler: (files: File[]) => void; /** A claim that is not on screen (a closed chat panel, say) never takes a paste. */ isActive?: () => boolean };

const claims: Claim[] = [];
let installed = false;

function onDocumentPaste(e: ClipboardEvent) {
  if (e.defaultPrevented) return;
  // The most recently used claim that is actually on screen.
  let top: Claim | undefined;
  for (let i = claims.length - 1; i >= 0; i--) {
    if (!claims[i].isActive || claims[i].isActive!()) {
      top = claims[i];
      break;
    }
  }
  if (!top) return;
  const files = filesFromClipboard(e.clipboardData);
  if (files.length === 0) return; // plain text: leave it to the browser
  e.preventDefault();
  top.handler(files);
}

function install() {
  if (installed || typeof document === 'undefined') return;
  document.addEventListener('paste', onDocumentPaste);
  installed = true;
}

/** `onFiles` receives pasted files while `enabled`. Call `prefer()` when the person clicks or focuses your area. */
export function usePasteFiles(onFiles: (files: File[]) => void, enabled = true, isActive?: () => boolean): { prefer: () => void } {
  const latest = useRef(onFiles);
  latest.current = onFiles;
  const activeRef = useRef(isActive);
  activeRef.current = isActive;
  const claimRef = useRef<Claim>({ handler: (files) => latest.current(files), isActive: () => (activeRef.current ? activeRef.current() : true) });

  useEffect(() => {
    if (!enabled) return;
    const claim = claimRef.current;
    claims.push(claim);
    install();
    return () => {
      const i = claims.indexOf(claim);
      if (i >= 0) claims.splice(i, 1);
    };
  }, [enabled]);

  return {
    prefer: () => {
      const claim = claimRef.current;
      const i = claims.indexOf(claim);
      if (i >= 0 && i !== claims.length - 1) {
        claims.splice(i, 1);
        claims.push(claim);
      }
    },
  };
}

/** For a field that should take pasted files itself: `<textarea onPaste={pasteFilesHandler(add)} />`. Text pastes are left alone. */
export function pasteFilesHandler(onFiles: (files: File[]) => void) {
  return (e: ReactClipboardEvent<HTMLElement>) => {
    const files = filesFromClipboard(e.clipboardData);
    if (files.length === 0) return;
    e.preventDefault();
    onFiles(files);
  };
}
