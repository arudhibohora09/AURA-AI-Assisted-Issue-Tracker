/** Digits with an optional leading +, and spaces, dashes or brackets between them. */
export const PHONE_RE = /^\+?[0-9][0-9 ()\-]{5,19}$/;
export const PHONE_MESSAGE = 'Enter a phone number using digits only, like +977 98XXXXXXXX';
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Password rule shown on the Settings and profile pages: 8+ characters with a number and a symbol. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return 'New password must be at least 8 characters';
  if (!/\d/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) return 'New password needs a number and a symbol';
  return null;
}
