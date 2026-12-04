import type { CSSProperties } from 'react';
import { DateTime } from '@/hooks/useCalendarMode';
import Link from 'next/link';
import { COLORS } from '@/lib/theme';
import { taskKey } from '@/lib/devKeys';

export type DevLinkItem = {
  id: string;
  kind: 'BRANCH' | 'COMMIT' | 'PULL_REQUEST' | 'DEPLOYMENT';
  title: string;
  url: string | null;
  state: string | null;
  author: string | null;
  branch: string | null;
  baseBranch: string | null;
  sha: string | null;
  environment: string | null;
  createdAt: string;
};

const STATE_COLORS: Record<string, string> = {
  open: '#2563EB',
  draft: '#64748B',
  merged: '#7C3AED',
  closed: '#DC2626',
  success: '#15803D',
  failure: '#DC2626',
  error: '#DC2626',
};

function Row({ link, children }: { link: DevLinkItem; children: React.ReactNode }) {
  const title = link.url ? (
    <a href={link.url} target="_blank" rel="noreferrer" style={{ color: COLORS.ink, fontWeight: 600 }}>
      {link.title}
    </a>
  ) : (
    <span style={{ fontWeight: 600, color: COLORS.ink }}>{link.title}</span>
  );
  return (
    <div style={rowStyle}>
      <div style={{ minWidth: 0, flex: 1 }}>
        {title}
        <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>{children}</div>
      </div>
      {link.state && <span style={{ ...chipStyle, background: STATE_COLORS[link.state] ?? '#64748B' }}>{link.state}</span>}
    </div>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <div style={{ marginBottom: 16 }}>
      <h4 style={{ margin: '0 0 6px', fontSize: 13, color: '#666', textTransform: 'uppercase', letterSpacing: 0.4 }}>
        {title} · {count}
      </h4>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{children}</div>
    </div>
  );
}

/** The ticket's "Development" box: what GitHub has reported about its branches, commits, pull requests and deployments. */
export default function DevelopmentPanel({ links, keyPrefix, number, slug }: { links: DevLinkItem[]; keyPrefix: string | null; number: number; slug: string }) {
  const key = taskKey(keyPrefix, number);
  const prs = links.filter((l) => l.kind === 'PULL_REQUEST');
  const branches = links.filter((l) => l.kind === 'BRANCH');
  const deployments = links.filter((l) => l.kind === 'DEPLOYMENT');
  // The same commit is reported again on each branch it is merged into - show it once, with all its branches.
  const commitMap = new Map<string, { link: DevLinkItem; branches: string[] }>();
  for (const c of links.filter((l) => l.kind === 'COMMIT')) {
    const id = c.sha ?? c.id;
    const entry = commitMap.get(id);
    if (entry) {
      if (c.branch && !entry.branches.includes(c.branch)) entry.branches.push(c.branch);
    } else commitMap.set(id, { link: c, branches: c.branch ? [c.branch] : [] });
  }
  const commits = [...commitMap.values()];

  if (links.length === 0) {
    return (
      <div style={{ color: '#888', fontSize: 14 }}>
        <p style={{ margin: '0 0 8px' }}>Nothing from GitHub yet.</p>
        <p style={{ margin: 0 }}>
          Put <b style={{ color: COLORS.ink }}>{key}</b> in a branch name (<code>feature/{key}-fix-login</code>), a commit message (<code>{key} fix button click</code>) or a pull request title and it shows up here.{' '}
          <Link href={`/projects/${slug}/development`} style={{ color: COLORS.primaryDark }}>
            Connect GitHub
          </Link>{' '}
          if you have not yet.
        </p>
      </div>
    );
  }

  return (
    <div>
      <Section title="Pull requests" count={prs.length}>
        {prs.map((l) => (
          <Row key={l.id} link={l}>
            {l.branch} → {l.baseBranch}
            {l.author ? ` · ${l.author}` : ''} · <DateTime value={l.createdAt} />
          </Row>
        ))}
      </Section>
      <Section title="Deployments" count={deployments.length}>
        {deployments.map((l) => (
          <Row key={l.id} link={l}>
            {l.sha ? `${l.sha.slice(0, 7)} · ` : ''}
            <DateTime value={l.createdAt} />
          </Row>
        ))}
      </Section>
      <Section title="Branches" count={branches.length}>
        {branches.map((l) => (
          <Row key={l.id} link={l}>
            {l.author ? `${l.author} · ` : ''}
            <DateTime value={l.createdAt} />
          </Row>
        ))}
      </Section>
      <Section title="Commits" count={commits.length}>
        {commits.map(({ link, branches: on }) => (
          <Row key={link.id} link={link}>
            {link.sha?.slice(0, 7)}
            {link.author ? ` · ${link.author}` : ''}
            {on.length ? ` · on ${on.join(', ')}` : ''} · <DateTime value={link.createdAt} />
          </Row>
        ))}
      </Section>
    </div>
  );
}

const rowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '8px 12px',
  border: `1px solid ${COLORS.border ?? '#E5E7EB'}`,
  borderRadius: 8,
  background: '#fff',
  fontSize: 14,
};

const chipStyle: CSSProperties = {
  color: '#fff',
  fontSize: 11,
  fontWeight: 700,
  padding: '2px 8px',
  borderRadius: 10,
  textTransform: 'capitalize',
  flexShrink: 0,
};
