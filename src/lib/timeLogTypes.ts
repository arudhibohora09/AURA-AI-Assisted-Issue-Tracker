// Pure, no server-only imports - safe to use from client components.

/** A full working day: 8 hours. A person's logged time for a day is expected to add up to exactly this. */
export const WORKDAY_MINUTES = 480;

export type DayStatus = 'complete' | 'under' | 'over';

export type TimeLogDay = {
  date: string; // YYYY-MM-DD (server local time)
  userId: string;
  userName: string;
  total: number;
  gap: number; // WORKDAY_MINUTES - total; positive = still to log
  status: DayStatus;
  byProject: { project: string; minutes: number }[];
};

export type TimeLogPerson = {
  userId: string;
  userName: string;
  days: number;
  totalMinutes: number;
  avgPerDay: number;
  complete: number;
  under: number;
  over: number;
  byProject: { project: string; minutes: number }[];
};

export type TimeLogReport = { days: TimeLogDay[]; people: TimeLogPerson[]; byProject: { project: string; minutes: number }[] };

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function dayStatus(total: number): DayStatus {
  return total === WORKDAY_MINUTES ? 'complete' : total < WORKDAY_MINUTES ? 'under' : 'over';
}

/** 450 -> "7h 30m" */
export function formatMinutes(minutes: number): string {
  const m = Math.round(minutes);
  const h = Math.floor(m / 60);
  return h ? `${h}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m % 60}m`;
}
