import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { getCurrentUser, isStaff } from '@/lib/auth';
import { REMINDER_LEAD_OPTIONS } from '@/lib/sprintMilestones';
import { getWorkspaceSettings } from '@/lib/workspaceSettings';
import { EMAIL_RE, passwordProblem } from '@/lib/passwordRules';


/**
 * Settings for the signed-in user.
 *   GET                        -> workspace settings + own profile
 *   PATCH { workspace: {…} }   -> workspace reminders / calendar (ADMIN only)
 *   PATCH { profile: {…} }     -> own name, username, email
 *   PATCH { password: {…} }    -> change own password
 *   PATCH { reminderLeadDays } -> legacy per-user value, kept for compatibility
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'PATCH') {
    res.setHeader('Allow', 'GET, PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = await getCurrentUser(req);
  if (!user) return res.status(401).json({ error: 'Not signed in' });
  if (!isStaff(user.role)) return res.status(403).json({ error: 'Not available for business accounts' });

  if (req.method === 'GET') {
    return res.status(200).json({
      workspace: await getWorkspaceSettings(),
      profile: { name: user.name, username: user.email, email: user.contactEmail ?? '' },
    });
  }

  const { workspace, profile, password, reminderLeadDays } = req.body ?? {};

  if (workspace) {
    if (user.role !== 'ADMIN') return res.status(403).json({ error: 'Only an admin can change workspace settings' });
    const data: Record<string, unknown> = {};
    if (workspace.reminderLeadDays !== undefined) {
      if (!REMINDER_LEAD_OPTIONS.includes(workspace.reminderLeadDays)) {
        return res.status(400).json({ error: `Days must be one of ${REMINDER_LEAD_OPTIONS.join(', ')}` });
      }
      data.reminderLeadDays = workspace.reminderLeadDays;
    }
    for (const key of ['remindDevSubmission', 'remindQaHandover', 'remindSprintEnd', 'remindTicketDue', 'notifyInApp', 'notifyEmail']) {
      if (workspace[key] !== undefined) {
        if (typeof workspace[key] !== 'boolean') return res.status(400).json({ error: `${key} must be true or false` });
        data[key] = workspace[key];
      }
    }
    if (workspace.calendarDefault !== undefined) {
      if (workspace.calendarDefault !== 'AD' && workspace.calendarDefault !== 'BS') return res.status(400).json({ error: 'calendarDefault must be AD or BS' });
      data.calendarDefault = workspace.calendarDefault;
    }
    if (workspace.weekStartsOn !== undefined) {
      if (workspace.weekStartsOn !== 0 && workspace.weekStartsOn !== 1) return res.status(400).json({ error: 'weekStartsOn must be 0 or 1' });
      data.weekStartsOn = workspace.weekStartsOn;
    }
    await prisma.workspaceSettings.upsert({ where: { id: 'default' }, update: data, create: { id: 'default', ...data } });
    return res.status(200).json({ workspace: await getWorkspaceSettings() });
  }

  if (profile) {
    const name = typeof profile.name === 'string' ? profile.name.trim() : '';
    const username = typeof profile.username === 'string' ? profile.username.trim() : '';
    const email = typeof profile.email === 'string' ? profile.email.trim() : '';
    if (!name || !username) return res.status(400).json({ error: 'Name and username are required' });
    if (email && !EMAIL_RE.test(email)) return res.status(400).json({ error: 'That email address does not look right' });
    if (username !== user.email) {
      const taken = await prisma.user.findUnique({ where: { email: username } });
      if (taken) return res.status(409).json({ error: 'That username is already taken' });
    }
    const updated = await prisma.user.update({ where: { id: user.id }, data: { name, email: username, contactEmail: email || null } });
    return res.status(200).json({ profile: { name: updated.name, username: updated.email, email: updated.contactEmail ?? '' } });
  }

  if (password) {
    const { current, next } = password;
    if (typeof current !== 'string' || typeof next !== 'string') return res.status(400).json({ error: 'Current and new password are required' });
    if (!(await bcrypt.compare(current, user.passwordHash))) return res.status(400).json({ error: 'Current password is wrong' });
    const problem = passwordProblem(next);
    if (problem) return res.status(400).json({ error: problem });
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 10) } });
    return res.status(200).json({ ok: true });
  }

  if (reminderLeadDays !== undefined) {
    if (typeof reminderLeadDays !== 'number' || !REMINDER_LEAD_OPTIONS.includes(reminderLeadDays)) {
      return res.status(400).json({ error: `reminderLeadDays must be one of ${REMINDER_LEAD_OPTIONS.join(', ')}` });
    }
    const updated = await prisma.user.update({ where: { id: user.id }, data: { reminderLeadDays } });
    return res.status(200).json({ reminderLeadDays: updated.reminderLeadDays });
  }

  return res.status(400).json({ error: 'Nothing to update' });
}
