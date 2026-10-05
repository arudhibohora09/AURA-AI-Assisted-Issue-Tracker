import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';
import { COLORS } from '@/lib/theme';

type Props = {
  name: string;
  src?: string | null;
  size?: number;
  /** Rounded square instead of a circle, for company logos. */
  square?: boolean;
  style?: CSSProperties;
};

export function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?'
  );
}

/** A profile photo, falling back to initials when there is none or it fails to load. */
export default function Avatar({ name, src, size = 34, square = false, style }: Props) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  const base: CSSProperties = {
    width: size,
    height: size,
    borderRadius: square ? Math.round(size / 5) : '50%',
    flexShrink: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    background: COLORS.primary,
    color: '#fff',
    fontSize: Math.max(10, Math.round(size / 2.8)),
    fontWeight: 700,
    fontStyle: 'normal',
    ...style,
  };

  if (src && !failed) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={name} onError={() => setFailed(true)} style={{ ...base, objectFit: 'cover' }} />;
  }
  return (
    <span style={base} aria-label={name}>
      {initialsOf(name)}
    </span>
  );
}
