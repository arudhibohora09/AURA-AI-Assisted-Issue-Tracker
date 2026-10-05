import type { CSSProperties } from 'react';
import { useState } from 'react';
import { COLORS } from '@/lib/theme';

type UserOption = { id: string; name: string };

type Props = {
  users: UserOption[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
};

export default function AssigneeDropdown({ users, selectedIds, onChange }: Props) {
  const [open, setOpen] = useState(false);

  function toggle(id: string) {
    onChange(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);
  }

  const selectedNames = users.filter((u) => selectedIds.includes(u.id)).map((u) => u.name);

  return (
    <div style={{ position: 'relative' }}>
      <button type="button" style={triggerStyle} onClick={() => setOpen((o) => !o)} title="Choose assignees for this task">
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selectedNames.length > 0 ? selectedNames.join(', ') : 'Select assignees'}
        </span>
        <span>▾</span>
      </button>
      {open && (
        <div style={panelStyle}>
          {users.map((u) => (
            <label key={u.id} style={optionStyle}>
              <input
                type="checkbox"
                checked={selectedIds.includes(u.id)}
                onChange={() => toggle(u.id)}
                title={`Toggle ${u.name} as assignee`}
              />
              {u.name}
            </label>
          ))}
          {users.length === 0 && <div style={{ padding: 10, fontSize: 12, color: '#999' }}>No users available</div>}
          <button type="button" style={doneButtonStyle} onClick={() => setOpen(false)} title="Close the assignee list">
            Done
          </button>
        </div>
      )}
    </div>
  );
}

const triggerStyle: CSSProperties = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: 6,
  border: `1px solid ${COLORS.border}`,
  background: '#fff',
  cursor: 'pointer',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 8,
  fontSize: 13,
  color: COLORS.ink,
  font: 'inherit',
};

const panelStyle: CSSProperties = {
  position: 'absolute',
  top: '100%',
  left: 0,
  right: 0,
  marginTop: 4,
  background: '#fff',
  border: `1px solid ${COLORS.border}`,
  borderRadius: 8,
  boxShadow: '0 8px 20px rgba(0,0,0,0.12)',
  zIndex: 10,
  maxHeight: 220,
  overflowY: 'auto',
  padding: 6,
};

const optionStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 13,
  padding: '6px 8px',
  borderRadius: 4,
  cursor: 'pointer',
};

const doneButtonStyle: CSSProperties = {
  width: '100%',
  marginTop: 4,
  padding: '6px 8px',
  borderRadius: 6,
  border: 'none',
  background: COLORS.primary,
  color: '#fff',
  cursor: 'pointer',
  fontSize: 12,
};
