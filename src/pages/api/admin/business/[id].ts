import type { NextApiRequest, NextApiResponse } from 'next';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { id } = req.query;
  if (typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid id' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Only admins can manage the business directory' });
  }

  const profile = await prisma.clientProfile.findUnique({ where: { id }, include: { user: true } });
  if (!profile) {
    return res.status(404).json({ error: 'Client not found' });
  }

  if (req.method === 'PATCH') {
    const { isActive, contactName, email, companyName, phone, projectId } = req.body ?? {};

    if (isActive !== undefined && typeof isActive !== 'boolean') {
      return res.status(400).json({ error: 'isActive must be a boolean' });
    }

    const userData: Prisma.UserUpdateInput = {};
    if (isActive !== undefined) userData.isActive = isActive;
    if (contactName !== undefined) {
      if (typeof contactName !== 'string' || !contactName.trim()) {
        return res.status(400).json({ error: 'Contact name cannot be empty' });
      }
      userData.name = contactName.trim();
    }
    if (email !== undefined) {
      if (typeof email !== 'string' || !email.trim()) {
        return res.status(400).json({ error: 'Email cannot be empty' });
      }
      const trimmedEmail = email.trim();
      if (trimmedEmail !== profile.user.email) {
        const existing = await prisma.user.findUnique({ where: { email: trimmedEmail } });
        if (existing) {
          return res.status(409).json({ error: 'A user with that email already exists' });
        }
      }
      userData.email = trimmedEmail;
    }

    const profileData: Prisma.ClientProfileUpdateInput = {};
    if (companyName !== undefined) {
      if (typeof companyName !== 'string' || !companyName.trim()) {
        return res.status(400).json({ error: 'Company name cannot be empty' });
      }
      profileData.companyName = companyName.trim();
    }
    if (phone !== undefined) {
      profileData.phone = typeof phone === 'string' && phone.trim() ? phone.trim() : null;
    }
    if (projectId !== undefined) {
      if (typeof projectId !== 'string' || !projectId.trim()) {
        return res.status(400).json({ error: 'projectId cannot be empty' });
      }
      const project = await prisma.project.findUnique({ where: { id: projectId } });
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }
      profileData.project = { connect: { id: projectId } };
    }

    const [, updatedProfile] = await prisma.$transaction([
      prisma.user.update({ where: { id: profile.userId }, data: userData }),
      prisma.clientProfile.update({ where: { id }, data: profileData, include: { user: true, project: true } }),
    ]);

    return res.status(200).json({
      client: {
        id: updatedProfile.id,
        companyName: updatedProfile.companyName,
        phone: updatedProfile.phone,
        logoUrl: updatedProfile.logoUrl,
        contactAvatarUrl: updatedProfile.user.avatarUrl,
        contactName: updatedProfile.user.name,
        email: updatedProfile.user.email,
        isActive: updatedProfile.user.isActive,
        projectId: updatedProfile.projectId,
        projectName: updatedProfile.project.name,
      },
    });
  }

  if (req.method === 'DELETE') {
    try {
      await prisma.user.delete({ where: { id: profile.userId } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        return res.status(409).json({
          error: 'This client has raised concerns on record and can’t be deleted — deactivate them instead.',
        });
      }
      throw err;
    }
    return res.status(204).end();
  }

  res.setHeader('Allow', 'PATCH, DELETE');
  return res.status(405).json({ error: 'Method not allowed' });
}
