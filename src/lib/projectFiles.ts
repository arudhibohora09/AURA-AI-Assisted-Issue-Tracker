import type { User } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { assertProjectAccess, ProjectAccessError } from '@/lib/chat';
import { canUseBdChannel } from '@/lib/bdChannel';
import { clientForDesk } from '@/lib/clientDesk';
import { isBusinessTeam } from '@/lib/leadTypes';
import type { SharedFile, FileSource } from '@/lib/chatFiles';

type Viewer = Pick<User, 'id' | 'role'>;

export const DOCUMENT_CATEGORIES = ['General', 'Requirements', 'Design', 'Contracts', 'Reports', 'Meeting notes', 'Other'];

const PER_SOURCE_LIMIT = 300;

/** What a person is allowed to see in a project's files. Each conversation keeps its own privacy rules. */
export async function projectFileAccess(user: Viewer, projectId: string) {
  if (user.role === 'CLIENT') return { member: false, library: false, devChat: false, clients: false };
  let member = true;
  try {
    await assertProjectAccess(projectId, user.id);
  } catch (err) {
    if (err instanceof ProjectAccessError) member = false;
    else throw err;
  }
  const devChat = await canUseBdChannel(user, projectId);
  return { member, library: member || devChat, devChat, clients: isBusinessTeam(user.role) };
}

type Row = { id: string; kind: string; storagePath: string; filename: string; mimeType: string; sizeBytes: number; createdAt: Date };

function toShared(a: Row, by: string, source: FileSource, extra: Partial<SharedFile> = {}): SharedFile {
  return { id: `${source}-${a.id}`, kind: a.kind, url: `/api/uploads/${a.storagePath}`, filename: a.filename, mimeType: a.mimeType, sizeBytes: a.sizeBytes, createdAt: a.createdAt.toISOString(), by, where: source, source, ...extra };
}

/** Every file that belongs to a project, from the library and from every conversation the viewer may read. */
export async function projectFiles(user: Viewer, project: { id: string }): Promise<SharedFile[]> {
  const access = await projectFileAccess(user, project.id);
  const files: SharedFile[] = [];
  const take = PER_SOURCE_LIMIT;
  const byDate = { createdAt: 'desc' } as const;
  const isManager = user.role === 'ADMIN' || user.role === 'PROJECT_MANAGER';

  const jobs: Promise<void>[] = [];

  if (access.library) {
    jobs.push(
      prisma.projectDocument.findMany({ where: { projectId: project.id }, orderBy: byDate, take, include: { uploadedBy: { select: { name: true } } } }).then((rows) => {
        for (const d of rows) {
          files.push(toShared({ ...d, kind: 'FILE' }, d.uploadedBy.name, 'Documents', { id: d.id, category: d.category, description: d.description, canDelete: isManager || d.uploadedById === user.id }));
        }
      })
    );
  }

  if (access.member) {
    jobs.push(
      prisma.messageAttachment.findMany({ where: { message: { projectId: project.id } }, orderBy: byDate, take, include: { message: { select: { author: { select: { name: true } } } } } }).then((rows) => {
        for (const a of rows) files.push(toShared(a, a.message.author.name, 'Project chat'));
      }),
      prisma.taskAttachment.findMany({ where: { task: { projectId: project.id } }, orderBy: byDate, take, include: { task: { select: { name: true } } } }).then((rows) => {
        for (const a of rows) files.push(toShared(a, 'Task', 'Tasks', { where: `Task · ${a.task.name}` }));
      })
    );
  }

  if (access.devChat) {
    jobs.push(
      prisma.bdMessageAttachment.findMany({ where: { message: { projectId: project.id } }, orderBy: byDate, take, include: { message: { select: { sender: { select: { name: true } } } } } }).then((rows) => {
        for (const a of rows) files.push(toShared(a, a.message.sender.name, 'Developer chat'));
      })
    );
  }

  if (access.clients) {
    jobs.push(
      (async () => {
        const profiles = await prisma.clientProfile.findMany({ where: { projectId: project.id }, select: { userId: true, companyName: true } });
        const allowed: { userId: string; companyName: string }[] = [];
        for (const p of profiles) if (await clientForDesk(user, p.userId)) allowed.push(p);
        if (allowed.length === 0) return;
        const company = new Map(allowed.map((p) => [p.userId, p.companyName]));
        const ids = allowed.map((p) => p.userId);
        const [messages, concerns] = await Promise.all([
          prisma.clientMessageAttachment.findMany({ where: { message: { projectId: project.id, clientUserId: { in: ids } } }, orderBy: byDate, take, include: { message: { select: { clientUserId: true, sender: { select: { name: true } } } } } }),
          prisma.clientConcernAttachment.findMany({ where: { concern: { projectId: project.id, clientUserId: { in: ids } } }, orderBy: byDate, take, include: { concern: { select: { clientUserId: true, subject: true } } } }),
        ]);
        for (const a of messages) files.push(toShared(a, a.message.sender.name, 'Client conversation', { where: `Client · ${company.get(a.message.clientUserId) ?? ''}` }));
        for (const a of concerns) files.push(toShared(a, company.get(a.concern.clientUserId) ?? 'Client', 'Client concerns', { where: `Concern · ${a.concern.subject}` }));
      })()
    );
  }

  await Promise.all(jobs);
  files.sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1));
  return files;
}
