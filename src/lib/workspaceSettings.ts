import { prisma } from '@/lib/prisma';

export type WorkspaceSettingsData = {
  reminderLeadDays: number;
  remindDevSubmission: boolean;
  remindQaHandover: boolean;
  remindSprintEnd: boolean;
  remindTicketDue: boolean;
  notifyInApp: boolean;
  notifyEmail: boolean;
  calendarDefault: 'AD' | 'BS';
  weekStartsOn: 0 | 1;
};

/** The single workspace-settings row, created with defaults on first read. */
export async function getWorkspaceSettings(): Promise<WorkspaceSettingsData> {
  const row = await prisma.workspaceSettings.upsert({ where: { id: 'default' }, update: {}, create: { id: 'default' } });
  return {
    reminderLeadDays: row.reminderLeadDays,
    remindDevSubmission: row.remindDevSubmission,
    remindQaHandover: row.remindQaHandover,
    remindSprintEnd: row.remindSprintEnd,
    remindTicketDue: row.remindTicketDue,
    notifyInApp: row.notifyInApp,
    notifyEmail: row.notifyEmail,
    calendarDefault: row.calendarDefault === 'BS' ? 'BS' : 'AD',
    weekStartsOn: row.weekStartsOn === 1 ? 1 : 0,
  };
}
