import type { Prisma, Project, Release } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { notifyUsers } from '@/lib/notify';
import { getStaffToNotify } from '@/lib/projectLeads';
import { taskKey } from '@/lib/devKeys';
import { formatVersion, levelOfRelease, nextVersion, LEVEL_LABELS } from '@/lib/versions';

/**
 * Creates the next version of a project when a production release is identified (see github.ts).
 *
 * The tickets of the release are the completed tickets that have not shipped in an earlier release.
 * The highest level among them decides which number goes up; see `versions.ts`.
 * The same GitHub delivery never makes two releases (`externalId`), and a release with no tickets is not made.
 */
export async function createRelease(
  project: Pick<Project, 'id' | 'slug' | 'name' | 'keyPrefix' | 'startVersion'>,
  candidateTaskIds: string[],
  meta: { externalId: string; sha?: string | null; environment?: string | null; actorId: string }
): Promise<Release | null> {
  if (candidateTaskIds.length === 0) return null;

  const done = await prisma.release.findFirst({ where: { projectId: project.id, externalId: meta.externalId } });
  if (done) return null;

  // Only tickets that are completed and have not shipped before. Sub tasks ship with their parent's project like any ticket.
  const tickets = await prisma.task.findMany({
    where: { id: { in: candidateTaskIds }, projectId: project.id, status: 'COMPLETED', releaseId: null },
    select: { id: true, number: true, name: true, taskType: true, architecturalChange: true, createdById: true, assignees: { select: { userId: true } } },
  });
  const level = levelOfRelease(tickets);
  if (!level) return null;

  let release: Release;
  try {
    release = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const latest = await tx.release.findFirst({ where: { projectId: project.id }, orderBy: [{ major: 'desc' }, { minor: 'desc' }, { bugfix: 'desc' }, { patch: 'desc' }] });
      const { parts, level: used } = nextVersion(latest, project.startVersion, level);
      const created = await tx.release.create({
        data: {
          projectId: project.id,
          version: formatVersion(parts),
          ...parts,
          level: used,
          externalId: meta.externalId,
          sha: meta.sha ?? null,
          environment: meta.environment ?? null,
        },
      });
      await tx.task.updateMany({ where: { id: { in: tickets.map((t) => t.id) } }, data: { releaseId: created.id } });
      return created;
    });
  } catch (e) {
    // Two deliveries for the same release raced: the other one won.
    if (typeof e === 'object' && e && 'code' in e && (e as { code?: string }).code === 'P2002') return null;
    throw e;
  }

  const keys = tickets.map((t) => taskKey(project.keyPrefix, t.number)).join(', ');
  const how = release.level === 'FIRST' ? LEVEL_LABELS.FIRST : `${LEVEL_LABELS[release.level]} release`;
  const recipients = [...(await getStaffToNotify(project.id)), ...tickets.flatMap((t) => [t.createdById, ...t.assignees.map((a) => a.userId)])];
  await notifyUsers(recipients, meta.actorId, 'STATUS_CHANGE', `${project.name} ${release.version} released (${how}): ${keys}`, `/projects/${project.slug}/development`);
  return release;
}

/** The latest version of a project, or null before the first release. */
export async function latestVersion(projectId: string): Promise<string | null> {
  const latest = await prisma.release.findFirst({ where: { projectId }, orderBy: [{ major: 'desc' }, { minor: 'desc' }, { bugfix: 'desc' }, { patch: 'desc' }], select: { version: true } });
  return latest?.version ?? null;
}
