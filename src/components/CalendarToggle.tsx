import type { CSSProperties } from 'react';
import { useCalendarMode } from '@/hooks/useCalendarMode';
import { COLORS } from '@/lib/theme';

export default function CalendarToggle() {
  const [mode, setMode] = useCalendarMode();
  const btn = (m: 'AD' | 'BS'): CSSProperties => ({
    flex: 1,
    padding: '7px 0',
    border: 'none',
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: 700,
    background: mode === m ? COLORS.primary : COLORS.cream,
    color: mode === m ? '#fff' : '#666',
  });
  return (
    <div style={{ display: 'flex', borderRadius: 999, overflow: 'hidden', border: `1px solid ${COLORS.border}` }} role="group" aria-label="Calendar">
      <button type="button" style={btn('AD')} onClick={() => setMode('AD')} title="Show dates in AD (Gregorian)">
        AD
      </button>
      <button type="button" style={btn('BS')} onClick={() => setMode('BS')} title="Show dates in BS (Bikram Sambat, Nepali)">
        BS
      </button>
    </div>
  );
}
