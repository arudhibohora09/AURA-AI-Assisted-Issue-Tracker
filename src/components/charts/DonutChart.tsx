import type { CSSProperties } from 'react';
import { useState } from 'react';
import { COLORS } from '@/lib/theme';

type Segment = { label: string; value: number; color: string; icon: string };

type Props = {
  title: string;
  segments: Segment[];
  centerLabel: string;
};

const SIZE = 180;
const RADIUS = 70;
const STROKE = 26;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 3;

export default function DonutChart({ title, segments, centerLabel }: Props) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = segments.reduce((sum, s) => sum + s.value, 0);

  let cumulative = 0;
  const arcs = segments.map((s, i) => {
    const fraction = total > 0 ? s.value / total : 0;
    const length = fraction * CIRCUMFERENCE;
    const offset = cumulative;
    cumulative += length;
    return { ...s, index: i, length, offset, fraction };
  });

  const activeSegment = hovered !== null ? arcs[hovered] : null;

  return (
    <div style={cardStyle}>
      <h3 style={titleStyle}>{title}</h3>
      <div style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', width: SIZE, height: SIZE, flexShrink: 0 }}>
          <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
            <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="#e3e1f5" strokeWidth={STROKE} />
            {total > 0 &&
              arcs.map((arc) => (
                <circle
                  key={arc.label}
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={RADIUS}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={STROKE}
                  strokeDasharray={`${Math.max(arc.length - GAP, 0)} ${CIRCUMFERENCE - arc.length + GAP}`}
                  strokeDashoffset={-arc.offset}
                  strokeLinecap="butt"
                  transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
                  opacity={hovered === null || hovered === arc.index ? 1 : 0.35}
                  style={{ transition: 'opacity 120ms', cursor: 'pointer' }}
                  onMouseEnter={() => setHovered(arc.index)}
                  onMouseLeave={() => setHovered((h) => (h === arc.index ? null : h))}
                />
              ))}
          </svg>
          <div style={centerStyle}>
            <div style={centerValueStyle}>{activeSegment ? activeSegment.value : total}</div>
            <div style={centerLabelStyle}>{activeSegment ? activeSegment.label : centerLabel}</div>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 150 }}>
          {arcs.map((arc) => (
            <div
              key={arc.label}
              style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', opacity: hovered === null || hovered === arc.index ? 1 : 0.5 }}
              onMouseEnter={() => setHovered(arc.index)}
              onMouseLeave={() => setHovered((h) => (h === arc.index ? null : h))}
              title={`${arc.label}: ${arc.value} (${total > 0 ? Math.round(arc.fraction * 100) : 0}%)`}
            >
              <span style={{ ...swatchStyle, background: arc.color }}>{arc.icon}</span>
              <span style={{ fontSize: 13, color: COLORS.ink, flex: 1 }}>{arc.label}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: COLORS.ink }}>{arc.value}</span>
              <span style={{ fontSize: 11, color: '#898781', width: 34, textAlign: 'right' }}>
                {total > 0 ? `${Math.round(arc.fraction * 100)}%` : '—'}
              </span>
            </div>
          ))}
          {total === 0 && <p style={{ color: '#aaa', fontSize: 13, margin: 0 }}>No data yet.</p>}
        </div>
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

const centerStyle: CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  pointerEvents: 'none',
  padding: 8,
};

const centerValueStyle: CSSProperties = {
  fontSize: 30,
  fontWeight: 700,
  color: COLORS.ink,
  fontFamily: 'var(--font-heading)',
  lineHeight: 1.1,
};

const centerLabelStyle: CSSProperties = {
  fontSize: 11,
  color: '#898781',
  textAlign: 'center',
  marginTop: 2,
};

const swatchStyle: CSSProperties = {
  width: 20,
  height: 20,
  borderRadius: 5,
  flexShrink: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: 11,
};
