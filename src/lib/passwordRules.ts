export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Password rule shown on the Settings and profile pages: 8+ characters with a number and a symbol. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return 'New password must be at least 8 characters';
  if (!/\d/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) return 'New password needs a number and a symbol';
  return null;
}
