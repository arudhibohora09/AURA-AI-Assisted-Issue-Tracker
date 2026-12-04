import { PHONE_MESSAGE, PHONE_RE } from '@/lib/passwordRules';
import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { BUSINESS_TEAM_ROLES, canManageLeads, isBusinessManager } from '@/lib/leadTypes';
import { createClientPortal } from '@/lib/clientPortal';

/**
 * POST { name, email, companyName, phone?, contactEmail?, projectId | newProjectName, emailLogin?, ownerId? }
 * A business development member creates a client's portal directly. The client belongs to the creator,
 * unless the manager picks another owner.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!canManageLeads(user.role)) return res.status(403).json({ error: 'Only the business development team can create client portals' });

  const { name, email, companyName, phone, contactEmail, projectId, newProjectName, emailLogin, ownerId } = req.body ?? {};

  if (typeof phone === 'string' && phone.trim() && !PHONE_RE.test(phone.trim())) return res.status(400).json({ error: PHONE_MESSAGE });

  let owner = user.id;
  if (typeof ownerId === 'string' && ownerId && ownerId !== user.id) {
    if (!isBusinessManager(user.role)) return res.status(403).json({ error: 'Only the business manager can create a client for someone else' });
    const target = await prisma.user.findFirst({ where: { id: ownerId, isActive: true, role: { in: [...BUSINESS_TEAM_ROLES] } } });
    if (!target) return res.status(400).json({ error: 'Owner must be an active business development team member' });
    owner = target.id;
  }

  const result = await createClientPortal({
    actorId: user.id,
    actor: user,
    ownerId: owner,
    name: typeof name === 'string' ? name : '',
    loginEmail: typeof email === 'string' ? email : '',
    contactEmail: typeof contactEmail === 'string' ? contactEmail : null,
    companyName: typeof companyName === 'string' ? companyName : '',
    phone: typeof phone === 'string' && phone.trim() ? phone.trim() : null,
    projectId: typeof projectId === 'string' && projectId ? projectId : null,
    newProjectName: typeof newProjectName === 'string' ? newProjectName : null,
    emailLogin: Boolean(emailLogin),
  });
  if (!result.ok) return res.status(result.status).json({ error: result.error });

  return res.status(201).json({ username: result.username, temporaryPassword: result.temporaryPassword, projectName: result.projectName, emailed: result.emailed });
}
