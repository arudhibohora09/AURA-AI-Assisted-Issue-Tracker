import type { NextApiRequest, NextApiResponse } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { minutesLoggedToday } from '@/lib/timeLogReport';
import { WORKDAY_MINUTES } from '@/lib/timeLogTypes';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { id } = req.query;
  if (typeof id !== 'string') {
    return res.status(400).json({ error: 'Invalid task id' });
  }

  const user = await getCurrentUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  if (user.role === 'CLIENT') {
    return res.status(403).json({ error: 'Not available for business accounts' });
  }

  const { minutes, note } = req.body ?? {};
  const parsedMinutes = Number(minutes);
  if (!Number.isFinite(parsedMinutes) || parsedMinutes <= 0) {
    return res.status(400).json({ error: 'minutes must be a positive number' });
  }

  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) {
    return res.status(404).json({ error: 'Task not found' });
  }

  // Time is logged for today only (past days are a read-only history), and a day holds at most a full workday.
  const wanted = Math.round(parsedMinutes);
  const already = await minutesLoggedToday(user.id);
  if (already + wanted > WORKDAY_MINUTES) {
    const left = Math.max(0, WORKDAY_MINUTES - already);
    return res.status(400).json({
      error: left === 0 ? `You have already logged the full ${WORKDAY_MINUTES} minutes for today.` : `Only ${left} minute${left === 1 ? '' : 's'} left today (${already} of ${WORKDAY_MINUTES} logged).`,
      todayMinutes: already,
    });
  }

  const entry = await prisma.timeLogEntry.create({
    data: {
      taskId: id,
      userId: user.id,
      minutes: wanted,
      note: typeof note === 'string' && note.trim() ? note.trim() : null,
    },
    include: { user: true },
  });

  return res.status(201).json({
    todayMinutes: already + wanted,
    entry: {
      id: entry.id,
      minutes: entry.minutes,
      note: entry.note,
      loggedAt: entry.loggedAt.toISOString(),
      userName: entry.user.name,
    },
  });
}
