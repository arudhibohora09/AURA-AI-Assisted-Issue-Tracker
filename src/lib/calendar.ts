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

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const AD_MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Friday, 4 December 2026" in AD, "Friday, 19 Mangsir 2083 BS" in BS. */
export function formatLongDate(value: string | Date | null | undefined, mode: CalendarMode): string {
  if (!value) return '';
  const date = toLocalDate(value);
  if (Number.isNaN(date.getTime())) return '';
  const bs = mode === 'BS' ? adToBs(date) : null;
  if (bs) return `${WEEKDAYS[date.getDay()]}, ${bs.d} ${BS_MONTHS[bs.m - 1]} ${bs.y} BS`;
  return `${WEEKDAYS[date.getDay()]}, ${date.getDate()} ${AD_MONTHS_LONG[date.getMonth()]} ${date.getFullYear()}`;
}

/** Short day label for charts: "Nov 29" in AD, "13 Mangsir" in BS. */
export function formatShortDate(value: string | Date | null | undefined, mode: CalendarMode): string {
  if (!value) return '';
  const date = toLocalDate(value);
  if (Number.isNaN(date.getTime())) return '';
  const bs = mode === 'BS' ? adToBs(date) : null;
  if (bs) return `${bs.d} ${BS_MONTHS[bs.m - 1]}`;
  return `${AD_MONTHS[date.getMonth()]} ${date.getDate()}`;
}

/** A date plus the clock time: "4 Dec 2026, 9:03 PM" (BS date in BS mode). Times are always local. */
export function formatDateTime(value: string | Date | null | undefined, mode: CalendarMode): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const h = date.getHours();
  const time = `${h % 12 === 0 ? 12 : h % 12}:${String(date.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  return `${formatDate(date, mode)}, ${time}`;
}
