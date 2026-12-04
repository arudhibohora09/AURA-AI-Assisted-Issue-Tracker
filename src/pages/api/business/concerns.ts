import type { NextApiRequest, NextApiResponse } from 'next';
import type { TaskPriority } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { notifyUsers } from '@/lib/notify';
import { bdRecipients, deskLink, serializeConcern } from '@/lib/clientDesk';

const URGENCY_TO_PRIORITY: Record<string, TaskPriority> = {
  LOW: 'LOW',
  NORMAL: 'NORMAL',
  HIGH: 'URGENT',
};

/** A client's own concerns (GET) and raising a new one (POST). It goes to the business development team, never to developers. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  if (user.role !== 'CLIENT' && user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'This endpoint is for business accounts only' });
  }

  const profile = await prisma.clientProfile.findUnique({ where: { userId: user.id }, include: { project: true } });

  if (req.method === 'GET') {
    // Admin with no business profile of their own sees only what they raised while previewing.
    const concerns = await prisma.clientConcern.findMany({
      where: { clientUserId: user.id },
      orderBy: { createdAt: 'desc' },
      include: { attachments: true, task: { select: { status: true } }, project: { select: { name: true } } },
    });
    return res.status(200).json({ concerns: concerns.map((c) => serializeConcern({ ...c, status: c.status, projectName: profile ? undefined : c.project.name })) });
  }

  if (req.method === 'POST') {
    const { subject, description, urgency, projectId: bodyProjectId } = req.body ?? {};
    if (typeof subject !== 'string' || !subject.trim() || typeof description !== 'string' || !description.trim()) {
      return res.status(400).json({ error: 'Subject and description are required' });
    }
    const priority = URGENCY_TO_PRIORITY[typeof urgency === 'string' ? urgency : 'NORMAL'] ?? 'NORMAL';

    let project: { id: string; name: string };
    let raisedByLabel: string;
    if (profile) {
      project = profile.project;
      raisedByLabel = profile.companyName;
    } else {
      if (typeof bodyProjectId !== 'string' || !bodyProjectId.trim()) {
        return res.status(400).json({ error: 'projectId is required when previewing without a business profile' });
      }
      const found = await prisma.project.findUnique({ where: { id: bodyProjectId } });
      if (!found) return res.status(404).json({ error: 'Project not found' });
      project = found;
      raisedByLabel = `${user.name} (admin preview)`;
    }

    const concern = await prisma.clientConcern.create({
      data: { projectId: project.id, clientUserId: user.id, subject: subject.trim(), description: description.trim(), priority },
      include: { attachments: true, task: { select: { status: true } } },
    });

    // The business development team hears about it; developers do not until BD forwards it.
    await notifyUsers(
      await bdRecipients(project.id, user.id),
      user.id,
      'ASSIGNMENT',
      `${raisedByLabel} raised a concern on ${project.name}: "${concern.subject}"`,
      await deskLink(user.id)
    );

    return res.status(201).json({ concern: serializeConcern({ ...concern, status: concern.status, projectName: profile ? undefined : project.name }) });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
