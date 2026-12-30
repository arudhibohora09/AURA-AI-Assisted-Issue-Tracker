import type { NextApiRequest, NextApiResponse } from 'next';
import { createReadStream } from 'fs';
import { stat } from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { ensureLocal } from '@/lib/storage';
import { assertProjectAccess, UPLOADS_DIR, ProjectAccessError } from '@/lib/chat';
import { isBusinessTeam } from '@/lib/leadTypes';
import { INLINE_SAFE_TYPES } from '@/lib/chatFiles';
import { clientForDesk } from '@/lib/clientDesk';
import { canUseBdChannel } from '@/lib/bdChannel';
import { projectFileAccess } from '@/lib/projectFiles';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  const segments = req.query.path;
  const parts = Array.isArray(segments) ? segments : typeof segments === 'string' ? [segments] : [];
  if (parts.length < 2 || parts.some((p) => p.includes('..'))) {
    return res.status(400).json({ error: 'Invalid path' });
  }

  const [projectId, ...rest] = parts;
  const resolved = path.join(UPLOADS_DIR, projectId, ...rest);
  if (!resolved.startsWith(path.join(UPLOADS_DIR, projectId))) {
    return res.status(400).json({ error: 'Invalid path' });
  }

  const storagePath = parts.join('/');

  // Direct messages live under uploads/direct/<thread>; only the two people in the thread may open them.
  const dmAttachment = parts[0] === 'direct' ? await prisma.directMessageAttachment.findFirst({ where: { storagePath }, include: { message: { include: { thread: true } } } }) : null;
  if (dmAttachment) {
    const thread = dmAttachment.message.thread;
    if (thread.userAId !== user.id && thread.userBId !== user.id) return res.status(403).json({ error: 'Not allowed' });
  }

  const projectMessageAttachment = await prisma.messageAttachment.findFirst({ where: { storagePath } });
  const taskAttachment = projectMessageAttachment ? null : await prisma.taskAttachment.findFirst({ where: { storagePath } });
  const clientMessageAttachment = projectMessageAttachment ? null : await prisma.clientMessageAttachment.findFirst({ where: { storagePath }, include: { message: true } });
  // A concern's files can also be a developer ticket's files: the copy made when BD forwards it, or a legacy ticket.
  const concernAttachment = projectMessageAttachment ? null : await prisma.clientConcernAttachment.findFirst({ where: { storagePath }, include: { concern: true } });

  const bdAttachment = projectMessageAttachment || taskAttachment || clientMessageAttachment || concernAttachment ? null : await prisma.bdMessageAttachment.findFirst({ where: { storagePath }, include: { message: true } });

  const projectDoc = parts[1] === 'docs' ? await prisma.projectDocument.findFirst({ where: { storagePath } }) : null;

  const attachment = projectDoc ?? dmAttachment ?? projectMessageAttachment ?? taskAttachment ?? clientMessageAttachment ?? concernAttachment ?? bdAttachment;
  if (!attachment) {
    return res.status(404).json({ error: 'Not found' });
  }

  const isMemberOf = async (id: string) => {
    try {
      await assertProjectAccess(id, user.id);
      return true;
    } catch (err) {
      if (err instanceof ProjectAccessError) return false;
      throw err;
    }
  };

  const staffHasProjectAccess = async () => {
    if (!isStaff(user.role)) return false;
    if (await isMemberOf(projectId)) return true;
    // A shared ticket's files are shown in every linked project that has a copy of it.
    if (!taskAttachment) return false;
    const owner = await prisma.task.findUnique({ where: { id: taskAttachment.taskId }, select: { sharedId: true } });
    if (!owner?.sharedId) return false;
    const copies = await prisma.task.findMany({ where: { sharedId: owner.sharedId }, select: { projectId: true } });
    for (const copy of copies) {
      if (await isMemberOf(copy.projectId)) return true;
    }
    return false;
  };

  if (bdAttachment) {
    // The developer / business development thread: only people who are in that project's thread.
    if (!(await canUseBdChannel(user, bdAttachment.message.projectId))) return res.status(403).json({ error: 'Not allowed' });
  }

  const clientOwnerId = clientMessageAttachment?.message.clientUserId ?? concernAttachment?.concern.clientUserId ?? null;
  if (clientOwnerId) {
    // Client conversations and concerns belong to the client and the business development team that serves
    // them. Developers never see these; they get the BD team's own copy attached to the ticket instead.
    const allowed =
      user.id === clientOwnerId ||
      (isBusinessTeam(user.role) && Boolean(await clientForDesk(user, clientOwnerId))) ||
      (Boolean(taskAttachment) && (await staffHasProjectAccess()));
    if (!allowed) return res.status(403).json({ error: 'Not allowed' });
  } else if (projectDoc) {
    // The project library: anyone who can open the project's files, which includes its business development people.
    if (!(await projectFileAccess(user, projectDoc.projectId)).library) return res.status(403).json({ error: 'Not allowed' });
  } else if (bdAttachment || dmAttachment) {
    // already authorised above
  } else if (!(await staffHasProjectAccess())) {
    return res.status(403).json({ error: isStaff(user.role) ? 'You are not a member of this project' : 'Not allowed' });
  }

  let fileStat;
  try {
    if (!(await ensureLocal(resolved))) return res.status(404).json({ error: 'Not found' });
    fileStat = await stat(resolved);
  } catch {
    return res.status(404).json({ error: 'Not found' });
  }

  const total = fileStat.size;
  res.setHeader('Content-Type', attachment.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  const wantsInline = req.query.inline === '1' && INLINE_SAFE_TYPES.has(attachment.mimeType);
  const media = attachment.mimeType.startsWith('video/') || attachment.mimeType.startsWith('audio/') || attachment.mimeType.startsWith('image/');
  if (('kind' in attachment ? attachment.kind : 'FILE') === 'FILE' && !wantsInline && !media) {
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(attachment.filename)}"`);
  }

  // Videos and voice notes need byte ranges so players can seek.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range && total > 0) {
    let start = range[1] ? Number(range[1]) : total - Number(range[2] || 0);
    let end = range[1] && range[2] ? Number(range[2]) : total - 1;
    start = Math.max(0, start);
    end = Math.min(end, total - 1);
    if (start > end) {
      res.setHeader('Content-Range', `bytes */${total}`);
      return res.status(416).end();
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', end - start + 1);
    createReadStream(resolved, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', total);
  createReadStream(resolved).pipe(res);
}
