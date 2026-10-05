import type { Burndown } from '@/lib/burndown';
import { COLORS } from '@/lib/theme';

const W = 640;
const H = 180;
const PAD = { l: 36, r: 12, t: 10, b: 24 };

export default function BurndownChart({ burndown }: { burndown: Burndown }) {
  const { series, total, unit } = burndown;
  if (total === 0 || series.length < 2) {
    return <p style={{ color: '#aaa', fontSize: 13 }}>Add work items to this sprint to see its burndown.</p>;
  }

  const x = (i: number) => PAD.l + (i / (series.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / total) * (H - PAD.t - PAD.b);
  const actual = series.map((p, i) => (p.remaining === null ? null : `${x(i)},${y(p.remaining)}`)).filter(Boolean).join(' ');
  const ideal = series.map((p, i) => `${x(i)},${y(p.ideal)}`).join(' ');
  const last = [...series].reverse().find((p) => p.remaining !== null);

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: W, height: 'auto' }} role="img" aria-label={`Burndown: ${last?.remaining ?? total} of ${total} ${unit} remaining`}>
        <line x1={PAD.l} y1={H - PAD.b} x2={W - PAD.r} y2={H - PAD.b} stroke={COLORS.border} />
        <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={H - PAD.b} stroke={COLORS.border} />
        <text x={PAD.l - 6} y={PAD.t + 4} fontSize={10} fill="#888" textAnchor="end">{total}</text>
        <text x={PAD.l - 6} y={H - PAD.b} fontSize={10} fill="#888" textAnchor="end">0</text>
        <text x={PAD.l} y={H - 6} fontSize={10} fill="#888">{series[0].date.slice(5)}</text>
        <text x={W - PAD.r} y={H - 6} fontSize={10} fill="#888" textAnchor="end">{series[series.length - 1].date.slice(5)}</text>
        <polyline points={ideal} fill="none" stroke="#bbb" strokeWidth={1.5} strokeDasharray="4 4" />
        <polyline points={actual} fill="none" stroke={COLORS.primary} strokeWidth={2.5} />
      </svg>
      <div style={{ display: 'flex', gap: 14, fontSize: 11, color: '#888' }}>
        <span><span style={{ color: COLORS.primary }}>━</span> Remaining {unit}</span>
        <span><span style={{ color: '#bbb' }}>╌</span> Ideal</span>
      </div>
    </div>
  );
}
