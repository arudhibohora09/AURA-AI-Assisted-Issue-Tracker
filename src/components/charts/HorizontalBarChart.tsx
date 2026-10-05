import type { CSSProperties } from 'react';
import { useState } from 'react';
import { COLORS } from '@/lib/theme';

const CHART_HUE = '#5b4bff';

type Row = { label: string; value: number };

type Props = {
  title: string;
  data: Row[];
};

export default function HorizontalBarChart({ title, data }: Props) {
  const [hovered, setHovered] = useState<string | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));

  return (
    <div style={cardStyle}>
      <h3 style={titleStyle}>{title}</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {data.map((row) => (
          <div
            key={row.label}
            style={{ display: 'flex', alignItems: 'center', gap: 10 }}
            onMouseEnter={() => setHovered(row.label)}
            onMouseLeave={() => setHovered((h) => (h === row.label ? null : h))}
          >
            <div style={labelStyle} title={row.label}>
              {row.label}
            </div>
            <div style={trackStyle}>
              <div
                style={{
                  height: 18,
                  width: `${(row.value / max) * 100}%`,
                  minWidth: row.value > 0 ? 4 : 0,
                  background: CHART_HUE,
                  opacity: hovered === null || hovered === row.label ? 1 : 0.55,
                  borderRadius: '0 4px 4px 0',
                  transition: 'opacity 120ms',
                }}
              />
            </div>
            <div style={valueStyle}>{row.value}</div>
          </div>
        ))}
        {data.length === 0 && <p style={{ color: '#aaa', fontSize: 13 }}>No data yet.</p>}
      </div>
    </div>
  );
}

const cardStyle: CSSProperties = {
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 20,
  padding: 20,
};

const titleStyle: CSSProperties = { fontSize: 14, margin: '0 0 14px', color: COLORS.ink };

const labelStyle: CSSProperties = {
  width: 150,
  flexShrink: 0,
  fontSize: 12,
  color: '#52514e',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
};

const trackStyle: CSSProperties = {
  flex: 1,
  background: '#e3e1f5',
  borderRadius: 4,
};

const valueStyle: CSSProperties = {
  width: 32,
  textAlign: 'right',
  fontSize: 12,
  color: COLORS.ink,
  fontWeight: 600,
};
