import type { NextApiRequest, NextApiResponse } from 'next';
import { copyFile, mkdir } from 'fs/promises';
import { ensureLocal, mirrorFile } from '@/lib/storage';
import path from 'path';
import type { TaskPriority } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isBusinessTeam } from '@/lib/leadTypes';
import { clientForDesk } from '@/lib/clientDesk';
import { notifyUsers } from '@/lib/notify';
import { UPLOADS_DIR } from '@/lib/chat';

const PRIORITIES: TaskPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];

/**
 * PATCH { action } on a client's concern, by the business development team that serves the client:
 *   forward { title?, brief, priority?, attachmentIds? }  creates the developer ticket from BD's own brief
 *   resolve { resolution? }                              BD sorted it out without developers
 *   decline { resolution }                               BD closes it, telling the client why
 *   reopen                                               puts a resolved / declined concern back to New
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PATCH') {
    res.setHeader('Allow', 'PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { id } = req.query;
  if (typeof id !== 'string') return res.status(400).json({ error: 'Invalid concern id' });

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isBusinessTeam(user.role)) return res.status(403).json({ error: 'Only the business development team handles client concerns' });

  const concern = await prisma.clientConcern.findUnique({ where: { id }, include: { attachments: true, project: true } });
  if (!concern) return res.status(404).json({ error: 'Concern not found' });
  const desk = await clientForDesk(user, concern.clientUserId);
  if (!desk) return res.status(404).json({ error: 'Concern not found' });

  const { action } = req.body ?? {};
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

  if (action === 'forward') {
    if (concern.taskId) return res.status(409).json({ error: 'This concern has already been forwarded to the developers' });
    const brief = text(req.body.brief);
    if (!brief) return res.status(400).json({ error: 'Write a short brief for the developers' });
    const title = text(req.body.title) || concern.subject;
    const priority: TaskPriority = PRIORITIES.includes(req.body.priority) ? req.body.priority : concern.priority;
    const wanted: Set<string> | null = Array.isArray(req.body.attachmentIds) ? new Set(req.body.attachmentIds.filter((x: unknown) => typeof x === 'string')) : null;
    const files = concern.attachments.filter((a) => (wanted ? wanted.has(a.id) : true));

    const task = await prisma.task.create({
      data: {
        projectId: concern.projectId,
        name: title,
        description: brief,
        taskType: 'CLIENT_CONCERN',
        priority,
        createdById: user.id,
        statusEvents: { create: { fromStatus: null, toStatus: 'BACKLOG', changedById: user.id, note: `Forwarded by ${user.name} (business development)` } },
      },
    });

    // The developers get their own copies of the client's screenshots and files, so the client's
    // conversation and portal stay private to the business development team.
    const dir = path.join(UPLOADS_DIR, concern.projectId, 'tasks', task.id);
    await mkdir(dir, { recursive: true });
    for (const a of files) {
      const name = `${Date.now()}-${path.basename(a.storagePath)}`;
      try {
        await ensureLocal(path.join(UPLOADS_DIR, a.storagePath));
        await copyFile(path.join(UPLOADS_DIR, a.storagePath), path.join(dir, name));
        await mirrorFile(path.join(dir, name));
      } catch {
        continue; // a missing file on disk should not block forwarding the concern
      }
      await prisma.taskAttachment.create({
        data: { taskId: task.id, kind: a.kind, storagePath: `${concern.projectId}/tasks/${task.id}/${name}`, filename: a.filename, mimeType: a.mimeType, sizeBytes: a.sizeBytes, caption: a.caption },
      });
    }

    await prisma.clientConcern.update({ where: { id }, data: { status: 'FORWARDED', taskId: task.id, forwardedById: user.id, forwardedAt: new Date() } });

    const [globalStaff, members] = await Promise.all([
      prisma.user.findMany({ where: { isActive: true, role: { in: ['ADMIN', 'PROJECT_MANAGER'] } }, select: { id: true } }),
      prisma.projectMember.findMany({ where: { projectId: concern.projectId }, select: { userId: true } }),
    ]);
    await notifyUsers(
      [...globalStaff.map((s) => s.id), ...members.map((m) => m.userId)],
      user.id,
      'ASSIGNMENT',
      `${user.name} (business development) forwarded a client issue on ${concern.project.name}: "${task.name}"`,
      `/projects/${concern.project.slug}/tasks/${task.id}`
    );
    await notifyUsers([concern.clientUserId], user.id, 'STATUS_CHANGE', `Our team is looking into "${concern.subject}".`, '/business');
    return res.status(200).json({ taskId: task.id, projectSlug: concern.project.slug });
  }

  if (action === 'resolve' || action === 'decline') {
    if (concern.taskId) return res.status(409).json({ error: 'This concern is with the developers. Its status follows the ticket.' });
    const resolution = text(req.body.resolution);
    if (action === 'decline' && !resolution) return res.status(400).json({ error: 'Tell the client why this is being closed' });
    await prisma.clientConcern.update({ where: { id }, data: { status: action === 'resolve' ? 'RESOLVED' : 'DECLINED', resolution: resolution || null } });
    await notifyUsers(
      [concern.clientUserId],
      user.id,
      'STATUS_CHANGE',
      action === 'resolve' ? `"${concern.subject}" has been resolved.` : `"${concern.subject}" has been closed.`,
      '/business'
    );
    return res.status(200).json({ ok: true });
  }

  if (action === 'reopen') {
    if (concern.taskId) return res.status(409).json({ error: 'This concern is with the developers' });
    await prisma.clientConcern.update({ where: { id }, data: { status: 'NEW', resolution: null } });
    return res.status(200).json({ ok: true });
  }

  return res.status(400).json({ error: 'Unknown action' });
}
