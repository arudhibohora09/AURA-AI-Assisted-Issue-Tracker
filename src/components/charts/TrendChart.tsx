import type { CSSProperties } from 'react';
import { useState } from 'react';
import { COLORS } from '@/lib/theme';

const CHART_HUE = '#5b4bff';
const WIDTH = 640;
const HEIGHT = 200;
const PAD_LEFT = 36;
const PAD_RIGHT = 12;
const PAD_TOP = 12;
const PAD_BOTTOM = 24;

type Point = { label: string; value: number };

type Props = {
  title: string;
  data: Point[];
};

export default function TrendChart({ title, data }: Props) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const plotW = WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotH = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const max = Math.max(1, ...data.map((d) => d.value));

  const x = (i: number) => PAD_LEFT + (data.length <= 1 ? 0 : (i / (data.length - 1)) * plotW);
  const y = (v: number) => PAD_TOP + plotH - (v / max) * plotH;

  const linePath = data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${y(d.value)}`).join(' ');
  const areaPath = data.length
    ? `${linePath} L ${x(data.length - 1)} ${PAD_TOP + plotH} L ${x(0)} ${PAD_TOP + plotH} Z`
    : '';

  const yTicks = [0, Math.round(max / 2), max];

  function handleMove(e: React.MouseEvent<SVGSVGElement>) {
    if (data.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * WIDTH;
    let nearest = 0;
    let best = Infinity;
    data.forEach((_, i) => {
      const d = Math.abs(x(i) - px);
      if (d < best) {
        best = d;
        nearest = i;
      }
    });
    setHoverIndex(nearest);
  }

  const hovered = hoverIndex !== null ? data[hoverIndex] : null;

  return (
    <div style={cardStyle}>
      <h3 style={titleStyle}>{title}</h3>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        style={{ width: '100%', height: 'auto', overflow: 'visible' }}
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverIndex(null)}
      >
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={PAD_LEFT} x2={WIDTH - PAD_RIGHT} y1={y(t)} y2={y(t)} stroke="#e3e1f5" strokeWidth={1} />
            <text x={PAD_LEFT - 8} y={y(t) + 3} textAnchor="end" fontSize={10} fill="#898781">
              {t}
            </text>
          </g>
        ))}

        {areaPath && <path d={areaPath} fill={CHART_HUE} opacity={0.1} />}
        {linePath && <path d={linePath} fill="none" stroke={CHART_HUE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}

        {data.map((d, i) => (
          <circle
            key={d.label}
            cx={x(i)}
            cy={y(d.value)}
            r={hoverIndex === i ? 5 : 4}
            fill={CHART_HUE}
            stroke="#fff"
            strokeWidth={2}
          />
        ))}

        {data.map((d, i) => (
          <text
            key={`x-${d.label}`}
            x={x(i)}
            y={HEIGHT - 4}
            textAnchor="middle"
            fontSize={9}
            fill="#898781"
            style={{ display: data.length > 14 && i % 2 !== 0 ? 'none' : 'block' }}
          >
            {d.label}
          </text>
        ))}

        {hoverIndex !== null && (
          <line x1={x(hoverIndex)} x2={x(hoverIndex)} y1={PAD_TOP} y2={PAD_TOP + plotH} stroke="#c3c2b7" strokeWidth={1} />
        )}
      </svg>
      {hovered && (
        <div style={tooltipStyle}>
          <strong style={{ color: COLORS.ink }}>{hovered.value}</strong> · {hovered.label}
        </div>
      )}
    </div>
  );
}

const cardStyle: CSSProperties = {
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 20,
  padding: 20,
};

const titleStyle: CSSProperties = { fontSize: 14, margin: '0 0 10px', color: COLORS.ink };

const tooltipStyle: CSSProperties = { fontSize: 12, color: '#666', marginTop: 6 };
