import type { CSSProperties } from 'react';
import { useCalendarMode } from '@/hooks/useCalendarMode';
import { BS_MAX_YEAR, BS_MIN_YEAR, BS_MONTHS, adToBs, bsDaysInMonth, bsToAdIso, toLocalDate } from '@/lib/calendar';

type Props = {
  /** Always an AD "YYYY-MM-DD" string (or ''), whichever calendar is showing. */
  value: string;
  onChange: (adIso: string) => void;
  required?: boolean;
  disabled?: boolean;
  /** Latest selectable AD date ("YYYY-MM-DD"). Later picks are clamped to it. */
  max?: string;
  /** Earliest selectable AD date. Only enforced by the AD picker; the server checks the rest. */
  min?: string;
  style?: CSSProperties;
  title?: string;
};

/** Date picker that follows the AD/BS switch but only ever stores AD, so the API and database are unchanged. */
export default function DateInput({ value, onChange, required, disabled, max, min, style, title }: Props) {
  const [mode] = useCalendarMode();

  if (mode === 'AD') {
    return <input style={style} type="date" value={value} max={max} min={min} onChange={(e) => onChange(e.target.value)} required={required} disabled={disabled} title={title} />;
  }

  const current = value ? adToBs(toLocalDate(value)) : null;
  const y = current?.y ?? 0;
  const m = current?.m ?? 0;
  const d = current?.d ?? 0;

  function emit(ny: number, nm: number, nd: number) {
    const iso = bsToAdIso({ y: ny, m: nm, d: Math.min(nd, bsDaysInMonth(ny, nm)) });
    if (iso) onChange(max && iso > max ? max : iso);
  }

  const years: number[] = [];
  const maxBs = max ? adToBs(toLocalDate(max)) : null;
  for (let yr = BS_MIN_YEAR; yr <= (maxBs ? Math.min(BS_MAX_YEAR, maxBs.y) : BS_MAX_YEAR); yr++) years.push(yr);
  const days = Array.from({ length: m && y ? bsDaysInMonth(y, m) : 32 }, (_, i) => i + 1);
  // Defaults used when one part is picked before the others.
  const fallbackY = y || adToBs(new Date())?.y || BS_MIN_YEAR;
  const fallbackM = m || 1;

  return (
    <div style={{ display: 'flex', gap: 4 }} title={title}>
      <select style={{ ...style, flex: 1 }} value={y || ''} onChange={(e) => emit(Number(e.target.value), fallbackM, d || 1)} required={required} disabled={disabled} aria-label="BS year">
        <option value="" disabled>Year</option>
        {years.map((yr) => <option key={yr} value={yr}>{yr}</option>)}
      </select>
      <select style={{ ...style, flex: 1 }} value={m || ''} onChange={(e) => emit(fallbackY, Number(e.target.value), d || 1)} required={required} disabled={disabled} aria-label="BS month">
        <option value="" disabled>Month</option>
        {BS_MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
      </select>
      <select style={{ ...style, flex: 1 }} value={d || ''} onChange={(e) => emit(fallbackY, fallbackM, Number(e.target.value))} required={required} disabled={disabled} aria-label="BS day">
        <option value="" disabled>Day</option>
        {days.map((dd) => <option key={dd} value={dd}>{dd}</option>)}
      </select>
    </div>
  );
}
