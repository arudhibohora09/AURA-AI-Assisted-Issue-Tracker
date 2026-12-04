import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { canManageLeads } from '@/lib/leadTypes';
import { canAccessLead } from '@/lib/businessAccess';
import { createClientPortal } from '@/lib/clientPortal';

/**
 * POST { projectId | newProjectName, name, email, companyName, phone?, emailLogin? }
 * Turns a lead into a client: a CLIENT login plus a portal on an existing or brand-new project.
 * The lead's owner (or whoever converts an unowned lead) becomes the client's owner.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid lead id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canManageLeads(user.role)) return res.status(403).json({ error: 'Only the business development team can create client portals' });

  const lead = await prisma.lead.findUnique({ where: { id } });
  if (!lead || !(await canAccessLead(user, lead))) return res.status(404).json({ error: 'Lead not found' });
  if (lead.clientProfileId) return res.status(409).json({ error: 'This lead already has a client portal' });

  const { projectId, newProjectName, name, email, companyName, phone, emailLogin } = req.body ?? {};
  const ownerId = lead.ownerId ?? user.id;

  const result = await createClientPortal({
    actorId: user.id,
    actor: user,
    ownerId,
    name: typeof name === 'string' ? name : '',
    loginEmail: typeof email === 'string' ? email : '',
    contactEmail: lead.email,
    companyName: typeof companyName === 'string' ? companyName : '',
    phone: typeof phone === 'string' ? phone : null,
    projectId: typeof projectId === 'string' && projectId ? projectId : null,
    newProjectName: typeof newProjectName === 'string' ? newProjectName : null,
    emailLogin: Boolean(emailLogin),
  });
  if (!result.ok) return res.status(result.status).json({ error: result.error });

  await prisma.lead.update({ where: { id: lead.id }, data: { status: 'WON', clientProfileId: result.clientProfileId, ownerId } });

  return res.status(201).json({ username: result.username, temporaryPassword: result.temporaryPassword, projectName: result.projectName, emailed: result.emailed });
}
