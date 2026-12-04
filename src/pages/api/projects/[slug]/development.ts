import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { ENVIRONMENT_TYPES, isValidPrefix } from '@/lib/devKeys';
import { isValidVersion } from '@/lib/versions';
import { newWebhookSecret } from '@/lib/github';
import { canManageDevelopment } from '@/lib/devAccess';
import type { EnvironmentType } from '@prisma/client';

/**
 * POST { action } on a project's development settings: 'prefix', 'connect', 'disconnect',
 * 'regenerate-secret', 'smart-commits', 'start-version' or 'environments'. Project leads, project managers and admins only.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { slug } = req.query;
  if (typeof slug !== 'string') return res.status(400).json({ error: 'Invalid project slug' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isStaff(user.role)) return res.status(403).json({ error: 'Not available for business accounts' });

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) return res.status(404).json({ error: 'Project not found' });
  // GET: the latest GitHub events, polled by the settings page while it waits for the first ping.
  if (req.method === 'GET') {
    const rows = await prisma.githubDelivery.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' }, take: 15 });
    return res.status(200).json({ deliveries: rows.map((d) => ({ id: d.id, event: d.event, summary: d.summary, createdAt: d.createdAt.toISOString() })) });
  }
  if (!(await canManageDevelopment(user, project.id))) {
    return res.status(403).json({ error: 'Only the project lead, a project manager or an admin can change this' });
  }

  const { action } = req.body ?? {};

  if (action === 'prefix') {
    const prefix = typeof req.body.prefix === 'string' ? req.body.prefix.trim().toUpperCase() : '';
    if (!isValidPrefix(prefix)) return res.status(400).json({ error: 'Use 2-10 capital letters or digits, starting with a letter (e.g. AURA)' });
    const taken = await prisma.project.findFirst({ where: { keyPrefix: prefix, NOT: { id: project.id } } });
    if (taken) return res.status(409).json({ error: `${prefix} is already used by another project` });
    await prisma.project.update({ where: { id: project.id }, data: { keyPrefix: prefix } });
    return res.status(200).json({ keyPrefix: prefix });
  }

  if (action === 'connect') {
    const repo = typeof req.body.repo === 'string' ? req.body.repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/$/, '') : '';
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) return res.status(400).json({ error: 'Enter the repository as owner/name, e.g. my-company/school-site' });
    const lower = repo.toLowerCase();
    const taken = await prisma.project.findFirst({ where: { githubRepo: lower, NOT: { id: project.id } } });
    if (taken) return res.status(409).json({ error: `${repo} is already connected to ${taken.name}` });
    const secret = project.githubSecret ?? newWebhookSecret();
    await prisma.project.update({ where: { id: project.id }, data: { githubRepo: lower, githubSecret: secret } });
    return res.status(200).json({ githubRepo: lower, githubSecret: secret });
  }

  if (action === 'disconnect') {
    await prisma.project.update({ where: { id: project.id }, data: { githubRepo: null, githubSecret: null } });
    return res.status(200).json({ githubRepo: null });
  }

  if (action === 'regenerate-secret') {
    if (!project.githubRepo) return res.status(400).json({ error: 'Connect a repository first' });
    const secret = newWebhookSecret();
    await prisma.project.update({ where: { id: project.id }, data: { githubSecret: secret } });
    return res.status(200).json({ githubSecret: secret });
  }

  if (action === 'start-version') {
    const version = typeof req.body.version === 'string' ? req.body.version.trim() : '';
    if (!isValidVersion(version)) return res.status(400).json({ error: 'Use four numbers separated by dots, for example 1.0.0.0' });
    if (await prisma.release.findFirst({ where: { projectId: project.id }, select: { id: true } })) {
      return res.status(409).json({ error: 'The first release already has a version, so the starting version can no longer change' });
    }
    await prisma.project.update({ where: { id: project.id }, data: { startVersion: version } });
    return res.status(200).json({ startVersion: version });
  }

  if (action === 'smart-commits') {
    const enabled = Boolean(req.body.enabled);
    await prisma.project.update({ where: { id: project.id }, data: { smartCommits: enabled } });
    return res.status(200).json({ smartCommits: enabled });
  }

  if (action === 'environments') {
    const list = Array.isArray(req.body.environments) ? req.body.environments : null;
    if (!list) return res.status(400).json({ error: 'environments must be a list' });
    const rows: { name: string; type: EnvironmentType; branch: string | null }[] = [];
    for (const e of list) {
      const name = typeof e?.name === 'string' ? e.name.trim() : '';
      if (!name) return res.status(400).json({ error: 'Every environment needs a name' });
      if (!ENVIRONMENT_TYPES.includes(e?.type)) return res.status(400).json({ error: `Pick a type for "${name}"` });
      if (rows.some((r) => r.name.toLowerCase() === name.toLowerCase())) return res.status(400).json({ error: `"${name}" is listed twice` });
      const branch = typeof e?.branch === 'string' && e.branch.trim() ? e.branch.trim() : null;
      rows.push({ name, type: e.type, branch });
    }
    await prisma.$transaction([
      prisma.devEnvironment.deleteMany({ where: { projectId: project.id } }),
      prisma.devEnvironment.createMany({ data: rows.map((r) => ({ ...r, projectId: project.id })) }),
    ]);
    return res.status(200).json({ environments: rows });
  }

  return res.status(400).json({ error: 'Unknown action' });
}
