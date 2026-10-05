import type { NextApiRequest, NextApiResponse } from 'next';
import { AttachmentKind, TaskPriority } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { notifyUsers } from '@/lib/notify';

const URGENCY_TO_PRIORITY: Record<string, TaskPriority> = {
  LOW: 'LOW',
  NORMAL: 'NORMAL',
  HIGH: 'URGENT',
};

type ConcernAttachment = {
  id: string;
  kind: AttachmentKind;
  storagePath: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  caption: string | null;
};

type ConcernRow = {
  id: string;
  name: string;
  description: string;
  status: string;
  priority: string;
  createdAt: Date;
  projectName?: string;
  attachments: ConcernAttachment[];
};

function serialize(c: ConcernRow) {
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    status: c.status,
    priority: c.priority,
    createdAt: c.createdAt.toISOString(),
    ...(c.projectName ? { projectName: c.projectName } : {}),
    attachments: c.attachments.map((a) => ({
      id: a.id,
      kind: a.kind,
      url: `/api/uploads/${a.storagePath}`,
      filename: a.filename,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      caption: a.caption,
    })),
  };
}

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
    if (profile) {
      const concerns = await prisma.task.findMany({
        where: { projectId: profile.projectId, createdById: user.id, taskType: 'CLIENT_CONCERN' },
        orderBy: { createdAt: 'desc' },
        include: { attachments: true },
      });
      return res.status(200).json({ concerns: concerns.map(serialize) });
    }

    // Admin with no business profile of their own — sees only concerns they personally
    // raised while testing, never other clients' concerns (those stay private to each client).
    const concerns = await prisma.task.findMany({
      where: { taskType: 'CLIENT_CONCERN', createdById: user.id },
      orderBy: { createdAt: 'desc' },
      include: { project: true, attachments: true },
    });
    return res.status(200).json({ concerns: concerns.map((c) => serialize({ ...c, projectName: c.project.name })) });
  }

  if (req.method === 'POST') {
    const { subject, description, urgency, projectId: bodyProjectId } = req.body ?? {};
    if (typeof subject !== 'string' || !subject.trim() || typeof description !== 'string' || !description.trim()) {
      return res.status(400).json({ error: 'Subject and description are required' });
    }
    const priority = URGENCY_TO_PRIORITY[typeof urgency === 'string' ? urgency : 'NORMAL'] ?? 'NORMAL';

    let targetProjectId: string;
    let targetProjectName: string;
    let targetProjectSlug: string;
    let raisedByLabel: string;

    if (profile) {
      targetProjectId = profile.projectId;
      targetProjectName = profile.project.name;
      targetProjectSlug = profile.project.slug;
      raisedByLabel = profile.companyName;
    } else {
      if (typeof bodyProjectId !== 'string' || !bodyProjectId.trim()) {
        return res.status(400).json({ error: 'projectId is required when previewing without a business profile' });
      }
      const project = await prisma.project.findUnique({ where: { id: bodyProjectId } });
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }
      targetProjectId = project.id;
      targetProjectName = project.name;
      targetProjectSlug = project.slug;
      raisedByLabel = `${user.name} (admin preview)`;
    }

    const concern = await prisma.task.create({
      data: {
        projectId: targetProjectId,
        name: subject.trim(),
        description: description.trim(),
        taskType: 'CLIENT_CONCERN',
        priority,
        createdById: user.id,
        statusEvents: {
          create: { fromStatus: null, toStatus: 'BACKLOG', changedById: user.id },
        },
      },
    });

    // Notify this project's own team (its roster in ProjectMember) so the people actually
    // staffed on it hear about a client bug immediately, not just global admins/PMs.
    const [globalStaff, projectMembers] = await Promise.all([
      prisma.user.findMany({ where: { isActive: true, role: { in: ['ADMIN', 'PROJECT_MANAGER'] } }, select: { id: true } }),
      prisma.projectMember.findMany({ where: { projectId: targetProjectId }, select: { userId: true } }),
    ]);
    const recipientIds = [...new Set([...globalStaff.map((s) => s.id), ...projectMembers.map((m) => m.userId)])];
    await notifyUsers(
      recipientIds,
      user.id,
      'ASSIGNMENT',
      `${raisedByLabel} raised a concern on ${targetProjectName}: "${concern.name}"`,
      `/projects/${targetProjectSlug}/tasks/${concern.id}`
    );

    return res.status(201).json({
      concern: serialize({ ...concern, projectName: profile ? undefined : targetProjectName, attachments: [] }),
    });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}
