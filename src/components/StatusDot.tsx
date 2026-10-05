import type { CSSProperties } from 'react';
import { TaskStatus } from '@prisma/client';
import { STATUS_ACCENTS, STATUS_LABELS } from '@/lib/statusFlow';

type Props = {
  status: TaskStatus;
  bold?: boolean;
};

export default function StatusDot({ status, bold }: Props) {
  return (
    <span style={wrapperStyle}>
      <span style={{ ...dotStyle, background: STATUS_ACCENTS[status] }} />
      <span style={{ fontSize: 13, fontWeight: bold ? 700 : 500, color: '#333' }}>{STATUS_LABELS[status]}</span>
    </span>
  );
}

const wrapperStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
};

const dotStyle: CSSProperties = {
  width: 8,
  height: 8,
  borderRadius: '50%',
  flexShrink: 0,
};
