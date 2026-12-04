import type { User } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { isStaff } from '@/lib/auth';
import { getWorkspaceSettings } from '@/lib/workspaceSettings';
import { sendMail } from '@/lib/mailer';
import { getSprintMilestones, milestonesForRole, reminderPhase, sprintAlert, type MilestoneKey } from '@/lib/sprintMilestones';

// This app has no background scheduler, so reminders are generated lazily: the notification bell
// polls /api/notifications, and that endpoint calls ensureReminders for the signed-in user.
// Each reminder carries a dedupeKey so it is created once, however often it is polled.

const THROTTLE_MS = 5 * 60 * 1000;
const lastRun = new Map<string, number>();

function describeDay(date: Date): string {
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export async function ensureReminders(user: User, now: Date = new Date()): Promise<void> {
  if (!isStaff(user.role)) return;
  const last = lastRun.get(user.id) ?? 0;
  if (now.getTime() - last < THROTTLE_MS) return;
  lastRun.set(user.id, now.getTime());

  const settings = await getWorkspaceSettings();
  const enabled: Record<MilestoneKey, boolean> = {
    DEV_SUBMISSION: settings.remindDevSubmission,
    QA_HANDOVER: settings.remindQaHandover,
    SPRINT_END: settings.remindSprintEnd,
  };
  const leadDays = settings.reminderLeadDays;

  const [memberships, assigned] = await Promise.all([
    prisma.projectMember.findMany({ where: { userId: user.id }, select: { projectId: true, role: true } }),
    prisma.task.findMany({
      where: { assignees: { some: { userId: user.id } }, sprintId: { not: null }, status: { not: 'COMPLETED' }, parentTaskId: null },
      select: { sprintId: true },
    }),
  ]);
  const roleByProject = new Map(memberships.map((m) => [m.projectId, m.role]));
  const assignedSprintIds = new Set(assigned.map((t) => t.sprintId as string));

  const sprints = await prisma.sprint.findMany({
    where: {
      status: { not: 'COMPLETED' },
      OR: [{ projectId: { in: [...roleByProject.keys()] } }, { id: { in: [...assignedSprintIds] } }, { createdById: user.id }],
    },
    include: { project: { select: { slug: true, name: true } } },
  });

  const rows: { userId: string; type: 'REMINDER'; message: string; link: string; dedupeKey: string }[] = [];
  for (const sprint of sprints) {
    // Role on this project decides which hand-offs concern the user. Creators count as leads;
    // people only assigned to a sprint's tickets count as developers.
    const projectRole = roleByProject.get(sprint.projectId);
    const relevant = new Set<MilestoneKey>(
      projectRole ? milestonesForRole(projectRole) : sprint.createdById === user.id ? milestonesForRole('LEAD') : milestonesForRole('DEVELOPER')
    );
    if (sprint.createdById === user.id) milestonesForRole('LEAD').forEach((k) => relevant.add(k));

    for (const milestone of getSprintMilestones(sprint)) {
      if (!relevant.has(milestone.key) || !enabled[milestone.key]) continue;
      const alert = sprintAlert(milestone.date, now);
      if (!alert) continue;

      const what = `${milestone.label} for "${sprint.name}" (${sprint.project.name})`;
      const when = describeDay(milestone.date);
      const message = alert.stage === 'today' ? `${what} is due today (${when}).` : `${what} is due in ${alert.days} day${alert.days === 1 ? '' : 's'} (${when}).`;
      const stage = alert.stage;
      rows.push({
        userId: user.id,
        type: 'REMINDER',
        message,
        link: `/projects/${sprint.project.slug}/sprints/${sprint.id}`,
        dedupeKey: `sprint:${sprint.id}:${milestone.key}:${stage}:${milestone.date.toISOString().slice(0, 10)}`,
      });
    }
  }

  const meetings = await prisma.projectMeeting.findMany({
    where: { startsAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) }, project: { members: { some: { userId: user.id } } } },
    select: { id: true, title: true, startsAt: true, project: { select: { slug: true, name: true } } },
  });
  for (const meeting of meetings) {
    const phase = reminderPhase(meeting.startsAt, leadDays, now);
    if (!phase) continue;
    const time = meeting.startsAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const what = `"${meeting.title}" (${meeting.project.name})`;
    const when = `${meeting.startsAt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
    rows.push({
      userId: user.id,
      type: 'REMINDER',
      message: phase.kind === 'today' ? `Meeting ${what} is today (${when}).` : `Meeting ${what} is in ${phase.days} day${phase.days === 1 ? '' : 's'} (${when}).`,
      link: `/projects/${meeting.project.slug}`,
      dedupeKey: `meeting:${meeting.id}:${phase.kind === 'today' ? 'today' : `lead:${leadDays}`}:${meeting.startsAt.toISOString()}`,
    });
  }

  if (settings.remindTicketDue) {
    const tickets = await prisma.task.findMany({
      where: { assignees: { some: { userId: user.id } }, status: { not: 'COMPLETED' }, deadline: { not: null }, parentTaskId: null },
      select: { id: true, name: true, deadline: true, project: { select: { slug: true } } },
    });
    for (const ticket of tickets) {
      const phase = reminderPhase(ticket.deadline as Date, leadDays, now);
      if (!phase) continue;
      const when = describeDay(ticket.deadline as Date);
      rows.push({
        userId: user.id,
        type: 'REMINDER',
        message: phase.kind === 'today' ? `"${ticket.name}" is due today (${when}).` : `"${ticket.name}" is due in ${phase.days} day${phase.days === 1 ? '' : 's'} (${when}).`,
        link: `/projects/${ticket.project.slug}/tasks/${ticket.id}`,
        dedupeKey: `task:${ticket.id}:${phase.kind === 'today' ? 'today' : `lead:${leadDays}`}:${(ticket.deadline as Date).toISOString().slice(0, 10)}`,
      });
    }
  }

  if (rows.length === 0) return;
  const existing = new Set(
    (await prisma.notification.findMany({ where: { userId: user.id, dedupeKey: { in: rows.map((r) => r.dedupeKey) } }, select: { dedupeKey: true } })).map((n) => n.dedupeKey)
  );
  const fresh = rows.filter((r) => !existing.has(r.dedupeKey));
  if (fresh.length === 0) return;

  if (settings.notifyInApp) await prisma.notification.createMany({ data: fresh, skipDuplicates: true });
  if (settings.notifyEmail && user.contactEmail) {
    for (const r of fresh) await sendMail(user.contactEmail, 'aura reminder', r.message);
  }
}
