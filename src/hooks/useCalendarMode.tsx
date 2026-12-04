import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { formatDate, formatDateTime, formatLongDate, formatShortDate, type CalendarMode } from '@/lib/calendar';

const KEY = 'calendarMode';
const EVENT = 'calendar-mode-change';

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

// Workspace default from Settings, used until the person picks AD or BS themselves in this browser.
let workspaceDefault: CalendarMode = 'AD';
let defaultRequested = false;

function loadWorkspaceDefault() {
  if (defaultRequested) return;
  defaultRequested = true;
  fetch('/api/settings')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data?.workspace?.calendarDefault === 'BS') {
        workspaceDefault = 'BS';
        window.dispatchEvent(new Event(EVENT));
      }
    })
    .catch(() => {});
}

function getSnapshot(): CalendarMode {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'BS' || saved === 'AD') return saved;
  } catch {
    // fall through to the workspace default
  }
  return workspaceDefault;
}

/** The user's AD/BS preference, shared across every component and remembered per browser.
 * The server render is always AD, so a BS user sees AD for one frame at most. */
export function useCalendarMode(): [CalendarMode, (mode: CalendarMode) => void] {
  const mode = useSyncExternalStore(subscribe, getSnapshot, () => 'AD' as CalendarMode);
  useEffect(loadWorkspaceDefault, []);
  const setMode = useCallback((next: CalendarMode) => {
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // private mode: the toggle just will not persist
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [mode, setMode];
}

export function useFormatDate(): (value: string | Date | null | undefined) => string {
  const [mode] = useCalendarMode();
  return useCallback((value) => formatDate(value, mode), [mode]);
}

type DateLike = string | Date | null | undefined;

export function useFormatDateTime(): (value: DateLike) => string {
  const [mode] = useCalendarMode();
  return useCallback((value) => formatDateTime(value, mode), [mode]);
}

export function useFormatLongDate(): (value: DateLike) => string {
  const [mode] = useCalendarMode();
  return useCallback((value) => formatLongDate(value, mode), [mode]);
}

export function useFormatShortDate(): (value: DateLike) => string {
  const [mode] = useCalendarMode();
  return useCallback((value) => formatShortDate(value, mode), [mode]);
}

/** Drop-in for `new Date(x).toLocaleString()`: shows the date and time in the chosen calendar. */
export function DateTime({ value }: { value: DateLike }) {
  const fmt = useFormatDateTime();
  return <>{fmt(value)}</>;
}
