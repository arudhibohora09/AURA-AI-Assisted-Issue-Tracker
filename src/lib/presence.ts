import { prisma } from '@/lib/prisma';

/** How long a heartbeat stays valid before the ticket is considered up for grabs again. */
export const PRESENCE_TTL_MS = 45_000;
export const PRESENCE_HEARTBEAT_MS = 15_000;

export type PresenceHolder = { userId: string; userName: string; updatedAt: string };

/**
 * Records that `userId` is looking at `taskId` right now. If someone else already holds
 * a fresh (non-stale) presence on this ticket, that holder is returned unchanged instead
 * of being overwritten — this is what lets a second person see "X already has this open"
 * and go work something else instead of colliding on the same ticket.
 */
export async function touchPresence(taskId: string, userId: string): Promise<{ holder: PresenceHolder; isSelf: boolean }> {
  const existing = await prisma.taskPresence.findUnique({ where: { taskId }, include: { user: true } });
  const isStale = !existing || Date.now() - existing.updatedAt.getTime() > PRESENCE_TTL_MS;

  if (!existing || existing.userId === userId || isStale) {
    let updated;
    try {
      updated = await prisma.taskPresence.upsert({
        where: { taskId },
        create: { taskId, userId },
        update: { userId },
        include: { user: true },
      });
    } catch (err) {
      // Two heartbeats can race on the first open (unique taskId); the row exists now, so just update it.
      if (!(err && typeof err === 'object' && 'code' in err && err.code === 'P2002')) throw err;
      updated = await prisma.taskPresence.update({ where: { taskId }, data: { userId }, include: { user: true } });
    }
    return {
      holder: { userId: updated.userId, userName: updated.user.name, updatedAt: updated.updatedAt.toISOString() },
      isSelf: true,
    };
  }

  return {
    holder: { userId: existing.userId, userName: existing.user.name, updatedAt: existing.updatedAt.toISOString() },
    isSelf: false,
  };
}

/** Releases `userId`'s hold on `taskId`, if they're the current holder. No-op otherwise. */
export async function releasePresence(taskId: string, userId: string): Promise<boolean> {
  const { count } = await prisma.taskPresence.deleteMany({ where: { taskId, userId } });
  return count > 0;
}

export async function getActivePresence(taskIds: string[]): Promise<Map<string, PresenceHolder>> {
  if (taskIds.length === 0) return new Map();
  const cutoff = new Date(Date.now() - PRESENCE_TTL_MS);
  const rows = await prisma.taskPresence.findMany({
    where: { taskId: { in: taskIds }, updatedAt: { gte: cutoff } },
    include: { user: true },
  });
  return new Map(rows.map((r) => [r.taskId, { userId: r.userId, userName: r.user.name, updatedAt: r.updatedAt.toISOString() }]));
}
