import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { generateTemporaryPassword } from '@/lib/passwords';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Only admins can manage the business directory' });
  }

  if (req.method === 'GET') {
    const profiles = await prisma.clientProfile.findMany({
      include: { user: true, project: true },
      orderBy: { createdAt: 'desc' },
    });
    return res.status(200).json({
      clients: profiles.map((p) => ({
        id: p.id,
        companyName: p.companyName,
        phone: p.phone,
        logoUrl: p.logoUrl,
        contactAvatarUrl: p.user.avatarUrl,
        contactName: p.user.name,
        email: p.user.email,
        isActive: p.user.isActive,
        projectId: p.projectId,
        projectName: p.project.name,
        createdAt: p.createdAt.toISOString(),
      })),
    });
  }

  if (req.method === 'POST') {
    const { name, email, companyName, projectId, phone } = req.body ?? {};
    if (
      typeof name !== 'string' || !name.trim() ||
      typeof email !== 'string' || !email.trim() ||
      typeof companyName !== 'string' || !companyName.trim() ||
      typeof projectId !== 'string' || !projectId.trim()
    ) {
      return res.status(400).json({ error: 'Name, email, company name, and project are required' });
    }

    const existing = await prisma.user.findUnique({ where: { email: email.trim() } });
    if (existing) {
      return res.status(409).json({ error: 'A user with that email already exists' });
    }

    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const temporaryPassword = generateTemporaryPassword();
    const created = await prisma.user.create({
      data: {
        name: name.trim(),
        email: email.trim(),
        passwordHash: await bcrypt.hash(temporaryPassword, 10),
        role: 'CLIENT',
        isActive: true,
        clientProfile: {
          create: {
            companyName: companyName.trim(),
            phone: typeof phone === 'string' && phone.trim() ? phone.trim() : null,
            projectId: project.id,
          },
        },
      },
      include: { clientProfile: { include: { project: true } } },
    });

    return res.status(201).json({
      client: {
        id: created.clientProfile!.id,
        companyName: created.clientProfile!.companyName,
        phone: created.clientProfile!.phone,
        logoUrl: created.clientProfile!.logoUrl,
        contactAvatarUrl: created.avatarUrl,
        contactName: created.name,
        email: created.email,
        isActive: created.isActive,
        projectId: created.clientProfile!.projectId,
        projectName: created.clientProfile!.project.name,
        createdAt: created.clientProfile!.createdAt.toISOString(),
      },
      temporaryPassword,
    });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
