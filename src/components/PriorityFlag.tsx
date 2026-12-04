import type { CSSProperties } from 'react';

/** One colour and name per priority, used for the flag on every ticket in the project board, sprints and bug list. */
export const PRIORITY_FLAG: Record<string, { color: string; label: string }> = {
  URGENT: { color: '#DC2626', label: 'Very urgent' },
  HIGH: { color: '#F97316', label: 'High' },
  NORMAL: { color: '#2563EB', label: 'Normal' },
  LOW: { color: '#9CA3AF', label: 'Low' },
};

export function priorityColor(priority: string): string {
  return (PRIORITY_FLAG[priority] ?? PRIORITY_FLAG.NORMAL).color;
}

/** A small flag icon coloured by priority; the tooltip names the priority. */
export function PriorityFlag({ priority, size = 16, style }: { priority: string; size?: number; style?: CSSProperties }) {
  const p = PRIORITY_FLAG[priority] ?? PRIORITY_FLAG.NORMAL;
  return (
    <span title={`${p.label} priority`} aria-label={`${p.label} priority`} role="img" style={{ display: 'inline-flex', flexShrink: 0, lineHeight: 0, ...style }}>
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 3v18" stroke={p.color} strokeWidth="2.4" strokeLinecap="round" />
        <path d="M5 4h13l-3 4.5L18 13H5z" fill={p.color} />
      </svg>
    </span>
  );
}

/** The coloured strip down the outer (left) edge of a ticket card or row, so priority reads at a glance. */
export function priorityEdge(priority: string): CSSProperties {
  return { borderLeft: `4px solid ${priorityColor(priority)}` };
}
