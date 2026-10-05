import DOMPurify from 'isomorphic-dompurify';

const ALLOWED_TAGS = ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'ul', 'ol', 'li', 'a', 'blockquote', 'code', 'pre'];
const ALLOWED_ATTR = ['href'];

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});

/** Sanitizes rich-text-editor HTML before it's stored — strips anything outside a small safe tag set. */
export function sanitizeRichText(html: string): string {
  return DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR }).trim();
}

const HTML_TAG_HINT = /<\/?(p|br|b|strong|i|em|u|s|ul|ol|li|a|blockquote|code|pre)\b/i;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const URL_REGEX = /(https?:\/\/[^\s<]+)|(\bwww\.[^\s<]+)/gi;

function linkifyEscaped(escaped: string): string {
  return escaped.replace(URL_REGEX, (match) => {
    const trailingMatch = match.match(/[.,;:!?)\]'"]+$/);
    const trailing = trailingMatch ? trailingMatch[0] : '';
    const core = trailing ? match.slice(0, -trailing.length) : match;
    const href = core.toLowerCase().startsWith('http') ? core : `https://${core}`;
    return `<a href="${href}" target="_blank" rel="noopener noreferrer">${core}</a>${trailing}`;
  });
}

/**
 * Safely renders a description-style field as HTML, handling both rich-text-editor
 * content (already HTML — sanitized again here as defense in depth) and legacy plain
 * text (escaped, newlines preserved, bare URLs auto-linked so they're clickable).
 */
export function renderDescriptionHtml(raw: string): string {
  if (!raw) return '';
  if (HTML_TAG_HINT.test(raw)) {
    return sanitizeRichText(raw);
  }
  const escaped = escapeHtml(raw).replace(/\n/g, '<br>');
  return linkifyEscaped(escaped);
}
