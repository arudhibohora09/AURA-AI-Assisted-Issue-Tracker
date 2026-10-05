import { randomBytes } from 'crypto';

/** Readable-ish random password for admin-created accounts, shown once and never stored in plaintext. */
export function generateTemporaryPassword(): string {
  return randomBytes(9).toString('base64url');
}
