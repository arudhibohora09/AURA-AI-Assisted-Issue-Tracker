import type { CSSProperties } from 'react';
import { useCalendarMode } from '@/hooks/useCalendarMode';
import DateInput from '@/components/DateInput';

type Props = {
  /** "YYYY-MM-DDTHH:mm" (the datetime-local format, AD), or ''. */
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  min?: string;
  style?: CSSProperties;
};

/** Date and time picker that follows the AD/BS switch and always stores an AD "YYYY-MM-DDTHH:mm" string. */
export default function DateTimeInput({ value, onChange, required, min, style }: Props) {
  const [mode] = useCalendarMode();
  if (mode === 'AD') {
    return <input type="datetime-local" style={style} value={value} min={min} required={required} onChange={(e) => onChange(e.target.value)} />;
  }
  const [date = '', time = ''] = value.split('T');
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 220px' }}>
        <DateInput style={style} value={date} required={required} onChange={(d) => onChange(d ? `${d}T${time || '09:00'}` : '')} />
      </div>
      <input type="time" style={{ ...style, flex: '0 1 110px' }} value={time} required={required} disabled={!date} onChange={(e) => onChange(`${date}T${e.target.value}`)} aria-label="Time" />
    </div>
  );
}
