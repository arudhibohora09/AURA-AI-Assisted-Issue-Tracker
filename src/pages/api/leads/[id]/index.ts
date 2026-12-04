import type { NextApiRequest, NextApiResponse } from 'next';
import type { LeadStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { BUSINESS_TEAM_ROLES, canManageLeads, isBusinessManager, LEAD_STATUSES } from '@/lib/leadTypes';
import { canAccessLead } from '@/lib/businessAccess';

/** PATCH { status?, ownerId?, notes? } — the lead's working fields. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid lead id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canManageLeads(user.role)) return res.status(403).json({ error: 'Only the business development team can manage leads' });

  const lead = await prisma.lead.findUnique({ where: { id } });
  if (!lead || !(await canAccessLead(user, lead))) return res.status(404).json({ error: 'Lead not found' });

  const { status, ownerId, notes } = req.body ?? {};
  const data: { status?: LeadStatus; ownerId?: string | null; notes?: string | null } = {};

  if (status !== undefined) {
    if (typeof status !== 'string' || !(LEAD_STATUSES as string[]).includes(status)) return res.status(400).json({ error: 'Invalid status' });
    data.status = status as LeadStatus;
  }
  if (ownerId !== undefined) {
    const target = ownerId === null || ownerId === '' ? null : ownerId;
    // Only the manager assigns work to other people; a member can take an unassigned lead or give theirs back.
    if (!isBusinessManager(user.role) && target !== null && target !== user.id) {
      return res.status(403).json({ error: 'Only the business manager can assign leads to other people' });
    }
    if (target === null) {
      data.ownerId = null;
    } else {
      const owner = typeof target === 'string' ? await prisma.user.findFirst({ where: { id: target, isActive: true, role: { in: [...BUSINESS_TEAM_ROLES] } } }) : null;
      if (!owner) return res.status(400).json({ error: 'Owner must be an active business development team member' });
      data.ownerId = owner.id;
    }
  }
  if (notes !== undefined) {
    if (notes !== null && typeof notes !== 'string') return res.status(400).json({ error: 'Invalid notes' });
    data.notes = typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 5000) : null;
  }

  const updated = await prisma.lead.update({ where: { id }, data });
  return res.status(200).json({ status: updated.status, ownerId: updated.ownerId, notes: updated.notes });
}
