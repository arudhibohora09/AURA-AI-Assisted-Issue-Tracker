import NepaliDate, { dateConfigMap } from 'nepali-date-converter';

// Pure, no server-only imports — safe to use from client components.

export type CalendarMode = 'AD' | 'BS';

export const BS_MONTHS = ['Baisakh', 'Jestha', 'Asar', 'Shrawan', 'Bhadra', 'Aswin', 'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra'];
const AD_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const BS_YEARS = Object.keys(dateConfigMap).map(Number).sort((a, b) => a - b);
export const BS_MIN_YEAR = BS_YEARS[0];
export const BS_MAX_YEAR = BS_YEARS[BS_YEARS.length - 1];

export type YMD = { y: number; m: number; d: number }; // m is 1-12

/** Accepts "YYYY-MM-DD" (read as a calendar date, no timezone shift), a full ISO string, or a Date. */
export function toLocalDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
}

export function toIsoDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function adToBs(date: Date): YMD | null {
  try {
    const n = new NepaliDate(date);
    return { y: n.getYear(), m: n.getMonth() + 1, d: n.getDate() };
  } catch {
    return null; // outside the supported BS range
  }
}

export function bsToAdIso({ y, m, d }: YMD): string | null {
  try {
    return toIsoDay(new NepaliDate(y, m - 1, d).toJsDate());
  } catch {
    return null;
  }
}

export function bsDaysInMonth(y: number, m: number): number {
  const row = dateConfigMap[String(y)];
  return row ? row[BS_MONTHS[m - 1] as keyof typeof row] : 30;
}

export function formatDate(value: string | Date | null | undefined, mode: CalendarMode): string {
  if (!value) return '';
  const date = toLocalDate(value);
  if (Number.isNaN(date.getTime())) return '';
  if (mode === 'BS') {
    const bs = adToBs(date);
    if (bs) return `${bs.d} ${BS_MONTHS[bs.m - 1]} ${bs.y} BS`;
  }
  return `${date.getDate()} ${AD_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}
