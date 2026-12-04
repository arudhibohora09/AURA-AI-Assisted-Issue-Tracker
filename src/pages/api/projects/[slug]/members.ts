import type { NextApiRequest, NextApiResponse } from 'next';
import { ProjectRole } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { teamAccess } from '@/lib/projectTeam';

const PROJECT_ROLES = new Set(Object.values(ProjectRole));

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { slug } = req.query;
  if (typeof slug !== 'string') {
    return res.status(400).json({ error: 'Invalid project slug' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (!isStaff(user.role)) {
    return res.status(403).json({ error: 'Not available for business accounts' });
  }

  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }

  if (req.method === 'GET') {
    const members = await prisma.projectMember.findMany({
      where: { projectId: project.id },
      include: { user: true },
      orderBy: { createdAt: 'asc' },
    });

    return res.status(200).json({
      members: members.map((m) => ({
        id: m.id,
        role: m.role,
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
      })),
    });
  }

  if (req.method === 'POST') {
    const access = await teamAccess(user, project.id);
    if (access === 'none') {
      return res.status(403).json({ error: 'Only admins, project managers and the project lead can manage the team' });
    }

    const { userId, role } = req.body ?? {};
    if (typeof userId !== 'string' || typeof role !== 'string' || !PROJECT_ROLES.has(role as ProjectRole)) {
      return res.status(400).json({ error: 'userId and a valid role are required' });
    }

    const targetUser = await prisma.user.findUnique({ where: { id: userId } });
    if (!targetUser || !targetUser.isActive) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (targetUser.role === 'CLIENT') {
      return res.status(400).json({ error: 'Business contacts aren’t added to the internal team roster' });
    }

    if (access === 'lead') {
      if (role === 'LEAD') return res.status(403).json({ error: 'Only admins and project managers can assign a project lead' });
      const existing = await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: project.id, userId } }, select: { role: true } });
      if (existing?.role === 'LEAD') return res.status(403).json({ error: 'Only admins and project managers can change a project lead' });
    }

    const member = await prisma.projectMember.upsert({
      where: { projectId_userId: { projectId: project.id, userId } },
      update: { role: role as ProjectRole },
      create: { projectId: project.id, userId, role: role as ProjectRole },
      include: { user: true },
    });

    return res.status(201).json({
      member: { id: member.id, role: member.role, userId: member.user.id, name: member.user.name, email: member.user.email },
    });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
