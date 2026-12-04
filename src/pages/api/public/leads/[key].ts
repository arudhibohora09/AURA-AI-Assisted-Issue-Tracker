import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { receiveLead } from '@/lib/leadIntake';

/**
 * The address a project's website posts its contact form to: POST /api/public/leads/<project key>.
 * Body: { name, email, message, company?, topic? } as JSON or form data. The key is publishable (it sits in the
 * website's HTML), so it only ever lets someone add a lead to that one project. If the project lists allowed
 * websites, requests from other origins are refused.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { key } = req.query;
  const project = typeof key === 'string' && key ? await prisma.project.findUnique({ where: { leadKey: key }, select: { id: true, leadOrigins: true } }) : null;

  // Browsers sending a cross-site request include an Origin header; honour the project's allow-list when it has one.
  const origin = req.headers.origin;
  const allowed = project && (project.leadOrigins.length === 0 || (typeof origin === 'string' && project.leadOrigins.includes(origin)));
  if (project && allowed) {
    res.setHeader('Access-Control-Allow-Origin', project.leadOrigins.length === 0 ? '*' : (origin as string));
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }

  if (req.method === 'OPTIONS') return res.status(allowed ? 204 : 403).end();
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!project) return res.status(404).json({ error: 'Unknown form key' });
  if (!allowed) return res.status(403).json({ error: 'This website is not allowed to send enquiries' });

  const result = await receiveLead(req, project.id);
  return res.status(result.status).json(result.body);
}
