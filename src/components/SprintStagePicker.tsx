import type { CSSProperties } from 'react';
import type { TaskStatus } from '@prisma/client';
import { STATUS_ACCENTS, STATUS_LABELS } from '@/lib/statusFlow';
import { COLORS } from '@/lib/theme';

type Props = {
  /** The project's stages, in board order: the only ones a sprint can use. */
  available: TaskStatus[];
  stages: TaskStatus[];
  endStage: TaskStatus | '';
  onChange: (stages: TaskStatus[], endStage: TaskStatus | '') => void;
};

/** Which end-stage a stage list should default to: the last pipeline stage picked (never Reverted). */
export function defaultEndStage(stages: TaskStatus[]): TaskStatus | '' {
  const candidates = stages.filter((s) => s !== 'REVERTED');
  return candidates[candidates.length - 1] ?? '';
}

export default function SprintStagePicker({ available, stages, endStage, onChange }: Props) {
  const endOptions = available.filter((s) => stages.includes(s) && s !== 'REVERTED');

  function toggle(stage: TaskStatus, on: boolean) {
    const next = available.filter((s) => (s === stage ? on : stages.includes(s)));
    onChange(next, endStage && next.includes(endStage) ? endStage : defaultEndStage(next));
  }

  return (
    <fieldset style={{ border: `1px solid ${COLORS.border}`, borderRadius: 12, padding: 12, margin: 0 }}>
      <legend style={{ fontSize: 13, color: '#444', padding: '0 6px' }}>Stages for this sprint</legend>
      <p style={{ margin: '0 0 8px', fontSize: 12, color: '#666' }}>Choose which of the project&apos;s stages tickets in this sprint move through.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 6 }}>
        {available.map((s) => (
          <label key={s} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <input type="checkbox" checked={stages.includes(s)} onChange={(e) => toggle(s, e.target.checked)} />
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: STATUS_ACCENTS[s] }} />
            {STATUS_LABELS[s]}
          </label>
        ))}
      </div>
      <label style={endLabelStyle}>
        End the sprint when tickets reach
        <select style={endSelectStyle} value={endStage} onChange={(e) => onChange(stages, e.target.value as TaskStatus)} required>
          {endOptions.length === 0 && <option value="">Pick at least one stage</option>}
          {endOptions.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      <p style={{ margin: '6px 0 0', fontSize: 12, color: '#666' }}>
        Tickets at this stage (or any later one) count as done, and anything not there is carried over when the sprint is completed.
      </p>
    </fieldset>
  );
}

const endLabelStyle: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: '#444', marginTop: 12, maxWidth: 280 };
const endSelectStyle: CSSProperties = { padding: '8px 10px', borderRadius: 8, border: `1px solid ${COLORS.border}`, font: 'inherit', background: '#fff' };
