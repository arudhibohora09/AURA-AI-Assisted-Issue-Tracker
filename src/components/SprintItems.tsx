import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { TaskStatus } from '@prisma/client';
import { useRowNav } from '@/hooks/useRowNav';
import { BOARD_COLUMNS, STATUS_ACCENTS, STATUS_LABELS } from '@/lib/statusFlow';
import { TYPE_COLORS, TYPE_LABELS, type WorkItemType } from '@/lib/taskTypes';
import { COLORS } from '@/lib/theme';

export type SprintItem = {
  id: string;
  number: number;
  name: string;
  status: TaskStatus;
  priority: string;
  taskType: WorkItemType;
  storyPoints: number | null;
  assignees: string[];
};

type Props = {
  projectSlug: string;
  /** The project's chosen stages; used for the board columns, grouping and status pickers. */
  stages: TaskStatus[];
  items: SprintItem[];
  /** Completed sprints are read-only: no status changes, no removing. */
  readOnly: boolean;
  importing: boolean;
  templateHref: string;
  newItemHref: string;
  onImportClick: () => void;
  onStatusChange: (id: string, status: TaskStatus) => void;
  onRemove: (id: string) => void;
  /** Rendered between the toolbar and the list (import results). */
  children?: ReactNode;
};

type GroupBy = 'none' | 'status' | 'priority' | 'type';
type View = 'list' | 'board';

const PRIORITY_RANK: Record<string, number> = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };
const PRIORITY_STYLE: Record<string, { color: string; bg: string; icon: string; label: string }> = {
  URGENT: { color: '#B91C1C', bg: '#FEE2E2', icon: '▲▲', label: 'Urgent' },
  HIGH: { color: '#C2410C', bg: '#FFEDD5', icon: '▲', label: 'High' },
  NORMAL: { color: '#4B5563', bg: '#F3F4F6', icon: '●', label: 'Normal' },
  LOW: { color: '#1D4ED8', bg: '#DBEAFE', icon: '▼', label: 'Low' },
};

import { PriorityFlag, priorityEdge } from '@/components/PriorityFlag';

function initials(name: string) {
  return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

function sortItems(items: SprintItem[]): SprintItem[] {
  return [...items].sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) || a.number - b.number);
}

export default function SprintItems({ projectSlug, stages, items, readOnly, importing, templateHref, newItemHref, onImportClick, onStatusChange, onRemove, children }: Props) {
  const [query, setQuery] = useState('');
  const [groupBy, setGroupBy] = useState<GroupBy>('none');
  const [view, setView] = useState<View>('list');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  // Project stages, plus any status a sprint item already sits in.
  const columns = useMemo(() => BOARD_COLUMNS.filter((c) => stages.includes(c) || items.some((i) => i.status === c)), [stages, items]);

  const unassigned = items.filter((i) => i.assignees.length === 0).length;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? items.filter((i) => `#${i.number} ${i.name} ${i.assignees.join(' ')} ${TYPE_LABELS[i.taskType]}`.toLowerCase().includes(q))
      : items;
    return sortItems(filtered);
  }, [items, query]);

  const groups = useMemo(() => {
    if (groupBy === 'none') return [{ key: 'all', label: '', items: visible }];
    const keyOf = (i: SprintItem) => (groupBy === 'status' ? i.status : groupBy === 'priority' ? i.priority : i.taskType);
    const order =
      groupBy === 'status' ? columns.map(String) : groupBy === 'priority' ? Object.keys(PRIORITY_RANK) : Array.from(new Set(visible.map((i) => i.taskType as string)));
    const labelOf = (k: string) => (groupBy === 'status' ? STATUS_LABELS[k as TaskStatus] : groupBy === 'priority' ? PRIORITY_STYLE[k]?.label ?? k : TYPE_LABELS[k as WorkItemType]);
    return order
      .map((k) => ({ key: k, label: labelOf(k), items: visible.filter((i) => keyOf(i) === k) }))
      .filter((g) => g.items.length > 0);
  }, [visible, groupBy, columns]);

  return (
    <div style={{ marginTop: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ fontSize: 16, color: COLORS.ink, margin: 0 }}>Sprint tasks</h2>
          <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>
            {items.length} item{items.length === 1 ? '' : 's'}
            {unassigned > 0 && <span style={{ color: '#B45309', fontWeight: 600 }}> · {unassigned} unassigned</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {!readOnly && (
            <div ref={menuRef} style={{ position: 'relative' }}>
              <button type="button" style={ghostButtonStyle} onClick={() => setMenuOpen((o) => !o)} disabled={importing} title="Bulk-create work items from Excel" aria-haspopup="menu" aria-expanded={menuOpen}>
                {importing ? 'Importing…' : 'Import ▾'}
              </button>
              {menuOpen && (
                <div style={menuStyle} role="menu">
                  <a href={templateHref} style={menuItemStyle} role="menuitem" onClick={() => setMenuOpen(false)} title="Download an Excel template for bulk-creating work items">
                    Download template
                  </a>
                  <button
                    type="button"
                    style={{ ...menuItemStyle, width: '100%', border: 'none', background: 'none', textAlign: 'left', cursor: 'pointer' }}
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onImportClick();
                    }}
                    title="Bulk-create work items in this sprint from an Excel file"
                  >
                    Import from Excel…
                  </button>
                </div>
              )}
            </div>
          )}
          <Link href={newItemHref} style={primaryLinkStyle} title="Create a new work item directly in this sprint">
            + New item
          </Link>
        </div>
      </div>

      {children}

      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <input style={{ ...controlStyle, flex: '1 1 160px', minWidth: 120 }} type="search" placeholder="Search items, people, types…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search work items" />
        {view === 'list' && (
          <select style={controlStyle} value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)} title="Group the list" aria-label="Group by">
            <option value="none">No grouping</option>
            <option value="status">Group by status</option>
            <option value="priority">Group by priority</option>
            <option value="type">Group by type</option>
          </select>
        )}
        <div style={{ display: 'flex', borderRadius: 6, overflow: 'hidden', border: `1px solid ${COLORS.border}` }} role="group" aria-label="View">
          {(['list', 'board'] as View[]).map((v) => (
            <button key={v} type="button" onClick={() => setView(v)} title={`${v === 'list' ? 'List' : 'Board'} view`} style={{ ...viewButtonStyle, background: view === v ? COLORS.primary : '#fff', color: view === v ? '#fff' : '#666' }}>
              {v === 'list' ? 'List' : 'Board'}
            </button>
          ))}
        </div>
      </div>

      {view === 'list' ? (
        <div style={listStyle}>
          {groups.map((g) => (
            <div key={g.key}>
              {g.label && (
                <div style={groupHeaderStyle}>
                  {g.label} <span style={{ color: '#aaa', fontWeight: 400 }}>({g.items.length})</span>
                </div>
              )}
              {g.items.map((item) => (
                <ItemRow key={item.id} columns={columns} item={item} projectSlug={projectSlug} readOnly={readOnly} onStatusChange={onStatusChange} onRemove={onRemove} />
              ))}
            </div>
          ))}
          {visible.length === 0 && <p style={{ color: '#aaa', fontSize: 13, padding: '12px 14px', margin: 0 }}>{items.length === 0 ? 'No sprint tasks yet. Pick some from the project tasks on the right.' : 'Nothing matches your search.'}</p>}
        </div>
      ) : (
        <div style={boardStyle}>
          {columns.map((status) => {
            const column = visible.filter((i) => i.status === status);
            return (
              <div key={status} style={boardColumnStyle}>
                <div style={{ ...boardHeaderStyle, borderTopColor: STATUS_ACCENTS[status] }}>
                  {STATUS_LABELS[status]} <span style={{ color: '#aaa', fontWeight: 400 }}>{column.length}</span>
                </div>
                {column.map((item) => (
                  <BoardCard key={item.id} columns={columns} item={item} projectSlug={projectSlug} readOnly={readOnly} onStatusChange={onStatusChange} />
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function BoardCard({ item, columns, projectSlug, readOnly, onStatusChange }: { item: SprintItem; columns: TaskStatus[]; projectSlug: string; readOnly: boolean; onStatusChange: Props['onStatusChange'] }) {
  const nav = useRowNav(`/projects/${projectSlug}/tasks/${item.id}`);
  return (
    <div {...nav} style={{ ...boardCardStyle, ...priorityEdge(item.priority), position: 'relative' }} title={`Open item #${item.number}`}>
      <PriorityFlag priority={item.priority} style={{ position: 'absolute', top: 8, right: 8 }} />
      <Link href={`/projects/${projectSlug}/tasks/${item.id}`} style={{ color: COLORS.ink, textDecoration: 'none', fontSize: 13, fontWeight: 600, overflowWrap: 'anywhere', paddingRight: 22, display: 'block' }}>
        <span style={{ color: '#aaa', fontWeight: 400 }}>#{item.number}</span> {item.name}
      </Link>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
        <TypeTag type={item.taskType} />
        <PriorityBadge priority={item.priority} />
        <span style={{ marginLeft: 'auto' }}>
          <Avatars names={item.assignees} />
        </span>
      </div>
      {!readOnly && (
        <div style={{ marginTop: 8 }}>
          <StatusPill status={item.status} options={columns} onChange={(s) => onStatusChange(item.id, s)} />
        </div>
      )}
    </div>
  );
}

function ItemRow({ item, columns, projectSlug, readOnly, onStatusChange, onRemove }: { item: SprintItem; columns: TaskStatus[]; projectSlug: string; readOnly: boolean; onStatusChange: Props['onStatusChange']; onRemove: Props['onRemove'] }) {
  const nav = useRowNav(`/projects/${projectSlug}/tasks/${item.id}`);
  return (
    <div {...nav} className={`sprint-row ${nav.className}`} style={{ ...rowStyle, ...priorityEdge(item.priority) }} title={`Open item #${item.number}`}>
      <PriorityFlag priority={item.priority} />
      <TypeTag type={item.taskType} />
      <Link href={`/projects/${projectSlug}/tasks/${item.id}`} style={titleLinkStyle} title={`View item #${item.number}`}>
        <span style={{ color: '#aaa', fontWeight: 400 }}>#{item.number}</span> {item.name}
      </Link>
      <PriorityBadge priority={item.priority} />
      {readOnly ? <StatusPill status={item.status} /> : <StatusPill status={item.status} options={columns} onChange={(s) => onStatusChange(item.id, s)} />}
      <Avatars names={item.assignees} />
      {!readOnly && (
        <button type="button" className="sprint-row-remove" style={removeButtonStyle} onClick={() => onRemove(item.id)} title="Move back to backlog" aria-label={`Move #${item.number} back to backlog`}>
          ×
        </button>
      )}
    </div>
  );
}

function TypeTag({ type }: { type: WorkItemType }) {
  const color = TYPE_COLORS[type];
  return (
    <span style={{ ...typeTagStyle, color, background: `${color}1A` }} title={TYPE_LABELS[type]}>
      {TYPE_LABELS[type]}
    </span>
  );
}

function PriorityBadge({ priority }: { priority: string }) {
  const p = PRIORITY_STYLE[priority] ?? PRIORITY_STYLE.NORMAL;
  return (
    <span style={{ ...priorityStyle, color: p.color, background: p.bg }} title={`${p.label} priority`}>
      <span aria-hidden style={{ fontSize: 8 }}>{p.icon}</span> {p.label}
    </span>
  );
}

function StatusPill({ status, options, onChange }: { status: TaskStatus; options?: TaskStatus[]; onChange?: (s: TaskStatus) => void }) {
  const accent = STATUS_ACCENTS[status];
  const base: CSSProperties = { ...statusPillStyle, color: status === 'COMPLETED' ? COLORS.mintText : accent, background: `${accent}1A`, borderColor: `${accent}55` };
  if (!onChange) return <span style={base}>{STATUS_LABELS[status]}</span>;
  return (
    <select style={{ ...base, cursor: 'pointer' }} value={status} onChange={(e) => onChange(e.target.value as TaskStatus)} title="Change status" aria-label="Status">
      {(options ?? BOARD_COLUMNS).map((s) => (
        <option key={s} value={s}>
          {STATUS_LABELS[s]}
        </option>
      ))}
    </select>
  );
}

function Avatars({ names }: { names: string[] }) {
  if (names.length === 0) {
    return (
      <span style={{ ...avatarStyle, background: '#fff', color: '#B45309', border: '1.5px dashed #D97706' }} title="Unassigned">
        ?
      </span>
    );
  }
  return (
    <span style={{ display: 'inline-flex' }}>
      {names.slice(0, 3).map((name, i) => (
        <span key={name} style={{ ...avatarStyle, marginLeft: i === 0 ? 0 : -6 }} title={name}>
          {initials(name)}
        </span>
      ))}
      {names.length > 3 && (
        <span style={{ ...avatarStyle, marginLeft: -6, background: '#9CA3AF' }} title={names.slice(3).join(', ')}>
          +{names.length - 3}
        </span>
      )}
    </span>
  );
}

const primaryLinkStyle: CSSProperties = { padding: '8px 14px', borderRadius: 6, background: COLORS.primary, color: '#fff', textDecoration: 'none', fontSize: 13, fontWeight: 600 };
const ghostButtonStyle: CSSProperties = { padding: '8px 12px', borderRadius: 6, border: `1px solid ${COLORS.border}`, background: '#fff', color: '#555', cursor: 'pointer', fontSize: 13 };
const menuStyle: CSSProperties = { position: 'absolute', right: 0, top: 'calc(100% + 4px)', minWidth: 180, background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 8, boxShadow: '0 6px 20px rgba(0,0,0,0.12)', zIndex: 20, padding: 4 };
const menuItemStyle: CSSProperties = { display: 'block', padding: '8px 10px', fontSize: 13, color: COLORS.ink, textDecoration: 'none', borderRadius: 6, font: 'inherit' };
const controlStyle: CSSProperties = { padding: '6px 10px', borderRadius: 6, border: `1px solid ${COLORS.border}`, font: 'inherit', fontSize: 13, background: '#fff' };
const viewButtonStyle: CSSProperties = { padding: '6px 12px', border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700 };
const listStyle: CSSProperties = { marginTop: 10, background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 8, overflow: 'hidden' };
const groupHeaderStyle: CSSProperties = { padding: '6px 12px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4, color: '#666', background: '#F7F5F0', borderBottom: `1px solid ${COLORS.border}` };
const rowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '6px 12px', minHeight: 36, borderBottom: `1px solid ${COLORS.border}` };
const titleLinkStyle: CSSProperties = { flex: 1, minWidth: 0, color: COLORS.ink, fontWeight: 600, fontSize: 13, textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
const typeTagStyle: CSSProperties = { fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 4, whiteSpace: 'nowrap', flexShrink: 0 };
const priorityStyle: CSSProperties = { fontSize: 11, fontWeight: 600, padding: '1px 7px', borderRadius: 10, whiteSpace: 'nowrap', flexShrink: 0 };
const statusPillStyle: CSSProperties = { fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 10, border: '1px solid', maxWidth: 170, flexShrink: 0, font: 'inherit' };
const pointsStyle: CSSProperties = { minWidth: 20, textAlign: 'center', fontSize: 11, fontWeight: 700, color: COLORS.ink, background: '#f2f1ed', borderRadius: 10, padding: '1px 6px', flexShrink: 0 };
const avatarStyle: CSSProperties = { width: 22, height: 22, borderRadius: '50%', background: COLORS.ink, color: '#fff', fontSize: 9, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: '1.5px solid #fff', flexShrink: 0 };
const removeButtonStyle: CSSProperties = { border: 'none', background: 'none', color: '#888', cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: '0 4px', flexShrink: 0 };
const boardStyle: CSSProperties = { marginTop: 10, display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 8, alignItems: 'flex-start' };
const boardColumnStyle: CSSProperties = { flex: '0 0 200px', background: '#F7F5F0', borderRadius: 8, padding: 8, display: 'flex', flexDirection: 'column', gap: 8 };
const boardHeaderStyle: CSSProperties = { fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.3, color: '#555', borderTop: '3px solid', paddingTop: 6 };
const boardCardStyle: CSSProperties = { background: '#fff', border: `1px solid ${COLORS.border}`, borderRadius: 6, padding: 8 };
