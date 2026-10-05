type Props = {
  /** "full" is the ring plus the wordmark; "mark" is just the Progress Halo ring. */
  variant?: 'full' | 'mark';
  /** "light" for light backgrounds (primary logo), "dark" for the reversed logo on dark backgrounds. */
  tone?: 'light' | 'dark';
  /** Height in px. The full logo is 3.6x as wide as tall: keep it at 96px wide or more (height 27+). */
  size?: number;
};

/** The official aura logo files from the brand kit, served from /public/brand. */
export default function Logo({ variant = 'full', tone = 'light', size = 32 }: Props) {
  const file = `aura-${variant === 'mark' ? 'mark' : 'logo-horizontal'}-${tone === 'dark' ? 'reversed' : 'primary'}.svg`;
  return <img src={`/brand/${file}`} alt="aura" height={size} style={{ height: size, width: 'auto', display: 'block' }} />;
}
