import type { NextApiRequest, NextApiResponse } from 'next';
import { ProjectRole } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { teamAccess } from '@/lib/projectTeam';

const PROJECT_ROLES = new Set(Object.values(ProjectRole));

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { slug, memberId } = req.query;
  if (typeof slug !== 'string' || typeof memberId !== 'string') {
    return res.status(400).json({ error: 'Invalid request' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  const project = await prisma.project.findUnique({ where: { slug } });
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }

  const access = await teamAccess(user, project.id);
  if (access === 'none') {
    return res.status(403).json({ error: 'Only admins, project managers and the project lead can manage the team' });
  }

  const member = await prisma.projectMember.findUnique({ where: { id: memberId } });
  if (!member || member.projectId !== project.id) {
    return res.status(404).json({ error: 'Member not found' });
  }
  if (access === 'lead' && member.role === 'LEAD') {
    return res.status(403).json({ error: 'Only admins and project managers can change a project lead' });
  }

  if (req.method === 'DELETE') {
    await prisma.projectMember.delete({ where: { id: memberId } });
    return res.status(204).end();
  }

  if (req.method === 'PATCH') {
    const { role } = req.body ?? {};
    if (typeof role !== 'string' || !PROJECT_ROLES.has(role as ProjectRole)) {
      return res.status(400).json({ error: 'A valid role is required' });
    }
    if (access === 'lead' && role === 'LEAD') {
      return res.status(403).json({ error: 'Only admins and project managers can assign a project lead' });
    }
    const updated = await prisma.projectMember.update({
      where: { id: memberId },
      data: { role: role as ProjectRole },
      include: { user: true },
    });
    return res.status(200).json({
      member: { id: updated.id, role: updated.role, userId: updated.user.id, name: updated.user.name, email: updated.user.email },
    });
  }

  res.setHeader('Allow', 'DELETE, PATCH');
  return res.status(405).json({ error: 'Method not allowed' });
}
