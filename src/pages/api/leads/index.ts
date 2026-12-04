import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { canManageLeads } from '@/lib/leadTypes';
import { receiveLead } from '@/lib/leadIntake';
import { leadScope } from '@/lib/businessAccess';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === 'GET') {
    const user = await getCurrentUser(req);
    if (!user) return res.status(401).json({ error: 'Not signed in' });
    if (!canManageLeads(user.role)) return res.status(403).json({ error: 'Only the business development team can view leads' });

    const leads = await prisma.lead.findMany({ where: await leadScope(user), orderBy: { createdAt: 'desc' }, include: { owner: { select: { name: true } }, project: { select: { name: true } } } });
    return res.status(200).json({
      leads: leads.map((l) => ({ id: l.id, name: l.name, email: l.email, company: l.company, status: l.status, ownerName: l.owner?.name ?? null, projectName: l.project?.name ?? null, createdAt: l.createdAt.toISOString() })),
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const result = await receiveLead(req, null);
  return res.status(result.status).json(result.body);
}
