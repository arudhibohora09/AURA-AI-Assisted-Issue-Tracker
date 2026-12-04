/** Pure helpers for pasting files and screenshots from the clipboard (Ctrl+V after a snip or a copy in Explorer). */

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
};

/** Browsers call a pasted screenshot "image.png"; give it a name people can tell apart. */
function friendlyName(file: File, index: number): File {
  const generic = !file.name || /^(image|blob|screenshot)\.\w+$/i.test(file.name);
  if (!generic || !file.type.startsWith('image/')) return file;
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const ext = EXTENSIONS[file.type] ?? 'png';
  return new File([file], `screenshot-${stamp}${index > 0 ? `-${index + 1}` : ''}.${ext}`, { type: file.type, lastModified: file.lastModified });
}

/** Every file on the clipboard: screenshots from the snipping tool, images copied from a page, files copied in Explorer. */
export function filesFromClipboard(data: DataTransfer | null | undefined): File[] {
  if (!data) return [];
  let files = Array.from(data.files ?? []);
  if (files.length === 0 && data.items) {
    // Some browsers only expose a pasted image through the items list.
    files = Array.from(data.items)
      .filter((item) => item.kind === 'file')
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
  }
  const seen = new Set<string>();
  const unique = files.filter((f) => {
    const key = `${f.name}|${f.size}|${f.type}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return unique.map(friendlyName);
}

export function clipboardHasFiles(data: DataTransfer | null | undefined): boolean {
  if (!data) return false;
  if (data.files && data.files.length > 0) return true;
  return Array.from(data.items ?? []).some((item) => item.kind === 'file');
}
