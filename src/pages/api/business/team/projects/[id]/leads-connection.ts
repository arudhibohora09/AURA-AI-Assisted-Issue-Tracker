import type { NextApiRequest, NextApiResponse } from 'next';
import { randomBytes } from 'crypto';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isBusinessManager } from '@/lib/leadTypes';

/**
 * POST { action: 'enable' | 'regenerate' | 'disable' | 'origins', origins?: string[] } on a project.
 * Manages the key the project's website uses to send contact-form enquiries into the CRM. Manager only.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid project id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isBusinessManager(user.role)) return res.status(403).json({ error: 'Only the business manager can connect a website' });

  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const { action, origins } = req.body ?? {};
  const newKey = () => randomBytes(18).toString('base64url');

  if (action === 'enable' || action === 'regenerate') {
    // Regenerating invalidates the old key: any website still using it stops delivering until updated.
    if (action === 'enable' && project.leadKey) return res.status(200).json({ leadKey: project.leadKey, leadOrigins: project.leadOrigins });
    const updated = await prisma.project.update({ where: { id }, data: { leadKey: newKey() } });
    return res.status(200).json({ leadKey: updated.leadKey, leadOrigins: updated.leadOrigins });
  }
  if (action === 'disable') {
    await prisma.project.update({ where: { id }, data: { leadKey: null } });
    return res.status(200).json({ leadKey: null, leadOrigins: project.leadOrigins });
  }
  if (action === 'origins') {
    if (!Array.isArray(origins)) return res.status(400).json({ error: 'origins must be a list of website addresses' });
    const clean: string[] = [];
    for (const raw of origins) {
      if (typeof raw !== 'string' || !raw.trim()) continue;
      try {
        const url = new URL(raw.trim());
        if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('protocol');
        clean.push(url.origin);
      } catch {
        return res.status(400).json({ error: `"${String(raw).trim()}" is not a valid website address (use e.g. https://myschool.edu.np)` });
      }
    }
    const updated = await prisma.project.update({ where: { id }, data: { leadOrigins: [...new Set(clean)] } });
    return res.status(200).json({ leadKey: updated.leadKey, leadOrigins: updated.leadOrigins });
  }
  return res.status(400).json({ error: 'action must be "enable", "regenerate", "disable" or "origins"' });
}
