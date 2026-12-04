import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { projectFileAccess, projectFiles } from '@/lib/projectFiles';
import { canDirectMessage } from '@/lib/direct';
import type { SharedFile } from '@/lib/chatFiles';

const FILE_LIMIT = 500;

type AttachmentRow = { id: string; kind: string; storagePath: string; filename: string; mimeType: string; sizeBytes: number; createdAt: Date };

function toShared(a: AttachmentRow, by: string, where: string): SharedFile {
  return { id: a.id, kind: a.kind, url: `/api/uploads/${a.storagePath}`, filename: a.filename, mimeType: a.mimeType, sizeBytes: a.sizeBytes, createdAt: a.createdAt.toISOString(), by, where };
}

/** GET ?project=<slug> every file of a project: its library and every conversation you may read; without it, every file I sent (project chats) or sent/received (direct messages). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });

  const files: SharedFile[] = [];
  const slug = typeof req.query.project === 'string' ? req.query.project : '';

  if (slug) {
    const project = await prisma.project.findUnique({ where: { slug }, select: { id: true } });
    if (!project) return res.status(404).json({ error: 'Project not found' });
    const access = await projectFileAccess(user, project.id);
    if (!access.library && !access.member && !access.clients) return res.status(403).json({ error: 'You do not have access to this project' });
    return res.status(200).json({ files: await projectFiles(user, project) });
  } else {
    const projectRows = await prisma.messageAttachment.findMany({
      where: { message: { authorId: user.id } },
      orderBy: { createdAt: 'desc' },
      take: FILE_LIMIT,
      include: { message: { select: { project: { select: { name: true } } } } },
    });
    for (const a of projectRows) files.push(toShared(a, 'You', a.message.project.name));

    if (canDirectMessage(user)) {
      const dmRows = await prisma.directMessageAttachment.findMany({
        where: { message: { thread: { OR: [{ userAId: user.id }, { userBId: user.id }] } } },
        orderBy: { createdAt: 'desc' },
        take: FILE_LIMIT,
        include: {
          message: {
            select: {
              senderId: true,
              sender: { select: { name: true } },
              thread: { select: { userAId: true, userA: { select: { name: true } }, userB: { select: { name: true } } } },
            },
          },
        },
      });
      for (const a of dmRows) {
        const t = a.message.thread;
        const other = t.userAId === user.id ? t.userB.name : t.userA.name;
        files.push(toShared(a, a.message.senderId === user.id ? 'You' : a.message.sender.name, `Direct · ${other}`));
      }
    }
  }

  files.sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1));
  return res.status(200).json({ files: files.slice(0, FILE_LIMIT) });
}
