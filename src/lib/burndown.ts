// Pure, no server-only imports — safe to use from client components.

export type BurndownTask = { points: number | null; completedAt: Date | null };
export type BurndownPoint = { date: string; remaining: number | null; ideal: number };
export type Burndown = { unit: 'points' | 'items'; total: number; series: BurndownPoint[] };

const DAY_MS = 24 * 60 * 60 * 1000;

function dayStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Remaining work at the end of each sprint day versus a straight-line ideal. Uses the sprint's
 * current items, so work added mid-sprint is counted as if it had been planned from day one.
 * Falls back to item counts when nothing has story points. */
export function computeBurndown(tasks: BurndownTask[], startDate: Date, endDate: Date, now: Date = new Date()): Burndown {
  const hasPoints = tasks.some((t) => (t.points ?? 0) > 0);
  const weight = (t: BurndownTask) => (hasPoints ? t.points ?? 0 : 1);
  const total = tasks.reduce((sum, t) => sum + weight(t), 0);

  const start = dayStart(startDate);
  const end = dayStart(endDate);
  const days = Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY_MS));
  const today = dayStart(now);

  const series: BurndownPoint[] = [];
  for (let i = 0; i <= days; i++) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const endOfDay = day.getTime() + DAY_MS;
    const future = day > today;
    const done = tasks.filter((t) => t.completedAt !== null && t.completedAt.getTime() < endOfDay).reduce((sum, t) => sum + weight(t), 0);
    series.push({
      date: day.toISOString().slice(0, 10),
      remaining: future ? null : total - done,
      ideal: Math.round(total * (1 - i / days) * 10) / 10,
    });
  }
  return { unit: hasPoints ? 'points' : 'items', total, series };
}
