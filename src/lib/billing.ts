import { isBusinessManager, isBusinessTeam } from '@/lib/leadTypes';

/** Billing is run by the same team that owns client relationships: BD and admins. */
export const canManageBilling = isBusinessTeam;

/** Plans, cancellations and voiding invoices are the business manager's call. */
export const canManagePlans = isBusinessManager;

/** Best address to email a client: their real contact email, else the login if it looks like an email. */
export function clientEmail(user: { email: string; contactEmail: string | null }): string | null {
  if (user.contactEmail) return user.contactEmail;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) ? user.email : null;
}
