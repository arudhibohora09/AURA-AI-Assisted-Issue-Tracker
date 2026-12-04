// Pure, no server-only imports — safe to use from client components.

export type LeadStatusKey = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'WON' | 'LOST';

export const LEAD_STATUSES: LeadStatusKey[] = ['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST'];

export const LEAD_LABELS: Record<LeadStatusKey, string> = {
  NEW: 'New',
  CONTACTED: 'Contacted',
  QUALIFIED: 'Qualified',
  WON: 'Won',
  LOST: 'Lost',
};

export const LEAD_COLORS: Record<LeadStatusKey, string> = {
  NEW: '#5B4BFF',
  CONTACTED: '#0891B2',
  QUALIFIED: '#CA8A04',
  WON: '#15803D',
  LOST: '#6B7280',
};

/** The business development team: members, their manager, and admins. */
export function isBusinessTeam(role: string): boolean {
  return role === 'ADMIN' || role === 'BUSINESS_MANAGER' || role === 'SALES';
}

/** The top of the BD hierarchy: the business manager, plus admins. Sees everything and runs the team. */
export function isBusinessManager(role: string): boolean {
  return role === 'ADMIN' || role === 'BUSINESS_MANAGER';
}

export const canManageLeads = isBusinessTeam;

/** Roles that can own a lead or a client. */
export const BUSINESS_TEAM_ROLES = ['SALES', 'BUSINESS_MANAGER', 'ADMIN'] as const;
