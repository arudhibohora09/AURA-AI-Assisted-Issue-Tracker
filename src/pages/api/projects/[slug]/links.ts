import type { NextApiRequest, NextApiResponse } from 'next';
import { randomUUID } from 'crypto';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';

/** PUT { projectIds }: admins set which projects this one shares tickets with (e.g. Web and Mobile). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PUT') {
    res.setHeader('Allow', 'PUT');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { slug } = req.query;
  if (typeof slug !== 'string') return res.status(400).json({ error: 'Invalid project slug' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (user.role !== 'ADMIN') return res.status(403).json({ error: 'Only admins can link projects' });

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const { projectIds } = req.body ?? {};
  if (!Array.isArray(projectIds) || !projectIds.every((x): x is string => typeof x === 'string')) {
    return res.status(400).json({ error: 'projectIds must be a list' });
  }
  const ids = [...new Set(projectIds)].filter((x) => x !== project.id);
  const targets = await prisma.project.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, linkGroup: true } });
  if (targets.length !== ids.length) return res.status(400).json({ error: 'Project not found' });
  const taken = targets.find((t) => t.linkGroup && t.linkGroup !== project.linkGroup);
  if (taken) return res.status(400).json({ error: `${taken.name} is already linked to other projects. Unlink it there first.` });

  const group = ids.length > 0 ? (project.linkGroup ?? randomUUID()) : null;
  await prisma.$transaction([
    // Drop the old members first, then add the chosen ones.
    ...(project.linkGroup ? [prisma.project.updateMany({ where: { linkGroup: project.linkGroup }, data: { linkGroup: null } })] : []),
    ...(group ? [prisma.project.updateMany({ where: { id: { in: [project.id, ...ids] } }, data: { linkGroup: group } })] : []),
  ]);
  return res.status(200).json({ projectIds: ids });
}
